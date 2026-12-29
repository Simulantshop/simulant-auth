/**
 * Fælles elevaktivitet. Alle apps kalder `recordActivity` ved væsentlige
 * handlinger og `recordPresence` (højst ca. én gang i minuttet) mens
 * brugeren er i appen. My Simulant læser via `getUserActivity` og
 * `getOrgActivity`.
 *
 * Fejl i logningen må aldrig bryde den handling, der logges.
 */
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "./db";
import { activityEvent, activityPresence, type ActivityEvent } from "./activity-schema";
import { ACTION_PATTERN, PRESENCE_MIN_GAP_MS, danishDay, danishDaySql, sanitizeMetadata, type UserAppStats } from "./activity-logic";
import { viewAsRoleForUser } from "./view-as-server";
import { NOT_VIEW_AS_SQL, markViewAsMetadata } from "./view-as-logic";

/** Udelukker handlinger lavet under "Vis som rolle" fra fremgang, rangliste og grafer. */
const notViewAs = sql.raw(` and ${NOT_VIEW_AS_SQL}`);

/** Dansk kalenderdag for created_at (serverens egen tidszone er UTC og kan ikke bruges). */
const eventDay = sql.raw(danishDaySql("created_at"));

export interface RecordActivityInput {
  app: string;
  /** "<entitet>.<verbum>", fx "order.created". */
  action: string;
  userId: string;
  userEmail?: string | null;
  userName?: string | null;
  organizationId?: string | null;
  role?: string | null;
  outcome?: "success" | "fail";
  target?: { type: string; id?: string | number | null; label?: string | null } | null;
  /** Ingen hemmeligheder; felter der ligner det fjernes automatisk. */
  metadata?: Record<string, unknown>;
  /**
   * Sessionens id (session.session.id). Så gælder "Vis som rolle" kun, hvis den er valgt i netop denne
   * session. Udeladt: brugerens nyeste visning på tværs af sessioner.
   */
  sessionId?: string | null;
}

export async function recordActivity(input: RecordActivityInput): Promise<void> {
  try {
    if (!input.userId || !input.app) return;
    if (!ACTION_PATTERN.test(input.action)) {
      console.warn("[activity] ugyldigt action-navn:", input.action);
      return;
    }
    // Ser en superadmin Simulant som en anden rolle, registreres den rigtige bruger stadig, men
    // handlingen mærkes (metadata.viewAsRole), så den ikke tæller som en rigtig elevs fremgang.
    const viewAs = await viewAsRoleForUser(input.userId, input.sessionId);
    await db.insert(activityEvent).values({
      app: input.app,
      action: input.action,
      outcome: input.outcome ?? "success",
      userId: input.userId,
      userEmail: input.userEmail ?? null,
      userName: input.userName ?? null,
      organizationId: input.organizationId ?? null,
      role: input.role ?? null,
      targetType: input.target?.type ?? null,
      targetId: input.target?.id != null ? String(input.target.id) : null,
      targetLabel: input.target?.label ? input.target.label.slice(0, 200) : null,
      metadata: sanitizeMetadata(markViewAsMetadata(input.metadata, viewAs)),
    });
  } catch (err) {
    console.error("[activity] insert fejlede:", err);
  }
}

export interface RecordPresenceInput {
  app: string;
  userId: string;
  organizationId?: string | null;
  /**
   * Sessionens id (session.session.id). Så gælder "Vis som rolle" kun, hvis den er valgt i netop denne
   * session. Udeladt: brugerens nyeste visning på tværs af sessioner.
   */
  sessionId?: string | null;
}

/** Tæller ét minut, hvis det forrige talte signal er ≥ ca. 60 s gammelt (PRESENCE_MIN_GAP_MS). */
export async function recordPresence(input: RecordPresenceInput, now: number = Date.now()): Promise<void> {
  try {
    if (!input.userId || !input.app) return;
    // Minutter under "Vis som rolle" er demo, ikke brug.
    if (await viewAsRoleForUser(input.userId, input.sessionId)) return;
    const day = danishDay(now);
    const org = input.organizationId ?? "";
    const at = new Date(now);
    await db
      .insert(activityPresence)
      .values({ userId: input.userId, organizationId: org, app: input.app, day, minutes: 1, firstSeenAt: at, lastSeenAt: at })
      .onConflictDoUpdate({
        target: [activityPresence.userId, activityPresence.organizationId, activityPresence.app, activityPresence.day],
        set: {
          minutes: sql`case when ${now} - ${activityPresence.lastSeenAt} >= ${PRESENCE_MIN_GAP_MS} then ${activityPresence.minutes} + 1 else ${activityPresence.minutes} end`,
          lastSeenAt: sql`case when ${now} - ${activityPresence.lastSeenAt} >= ${PRESENCE_MIN_GAP_MS} then ${now} else ${activityPresence.lastSeenAt} end`,
        },
      });
  } catch (err) {
    console.error("[activity] presence fejlede:", err);
  }
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null ? null : Number(v));

/** Stats pr. (bruger, app) for en skole – eller én bruger. */
export async function getAppStats(
  organizationId: string,
  userId?: string,
): Promise<Array<UserAppStats & { userId: string }>> {
  const userFilter = userId ? sql` and user_id = ${userId}` : sql``;
  const ev = await db.all<Row>(sql`
    select user_id, app, count(*) as actions,
      group_concat(distinct action) as distinct_actions,
      min(created_at) as first_at, max(created_at) as last_at
    from activity_event
    where organization_id = ${organizationId} and outcome = 'success'${userFilter}${notViewAs}
    group by user_id, app`);
  const pr = await db.all<Row>(sql`
    select user_id, app, sum(minutes) as minutes,
      min(first_seen_at) as first_at, max(last_seen_at) as last_at
    from activity_presence
    where organization_id = ${organizationId}${userFilter}
    group by user_id, app`);
  // Aktive dage: forskellige danske datoer med en handling eller tilstedeværelse (en dag med begge er én).
  const dayRows = await db.all<Row>(sql`
    select user_id, app, count(*) as days from (
      select user_id, app, ${eventDay} as day from activity_event
      where organization_id = ${organizationId} and outcome = 'success'${userFilter}${notViewAs}
      union
      select user_id, app, day from activity_presence
      where organization_id = ${organizationId}${userFilter}
    ) group by user_id, app`);
  const map = new Map<string, UserAppStats & { userId: string }>();
  const key = (u: unknown, a: unknown) => `${u}\u0000${a}`;
  const days = new Map(dayRows.map((r) => [key(r.user_id, r.app), Number(r.days)]));
  for (const r of ev) {
    map.set(key(r.user_id, r.app), {
      userId: String(r.user_id),
      app: String(r.app),
      actions: Number(r.actions),
      distinctActions: String(r.distinct_actions ?? "").split(",").filter(Boolean),
      minutes: 0,
      activeDays: days.get(key(r.user_id, r.app)) ?? 0,
      firstAt: num(r.first_at),
      lastAt: num(r.last_at),
    });
  }
  for (const r of pr) {
    const k = key(r.user_id, r.app);
    const cur = map.get(k);
    const first = num(r.first_at);
    const last = num(r.last_at);
    if (cur) {
      cur.minutes = Number(r.minutes);
      cur.firstAt = Math.min(cur.firstAt ?? Infinity, first ?? Infinity);
      cur.lastAt = Math.max(cur.lastAt ?? 0, last ?? 0) || null;
    } else {
      map.set(k, {
        userId: String(r.user_id),
        app: String(r.app),
        actions: 0,
        distinctActions: [],
        minutes: Number(r.minutes),
        activeDays: days.get(k) ?? 0,
        firstAt: first,
        lastAt: last,
      });
    }
  }
  return [...map.values()];
}

export interface ActionCount {
  userId: string;
  app: string;
  action: string;
  /** Hvor mange gange handlingen er gjort (gentagelser tæller). */
  count: number;
  firstAt: number;
  lastAt: number;
}

/** Antal gange pr. handling pr. (bruger, app) for en skole – eller én bruger. */
export async function getActionCounts(organizationId: string, userId?: string): Promise<ActionCount[]> {
  const userFilter = userId ? sql` and user_id = ${userId}` : sql``;
  const rows = await db.all<Row>(sql`
    select user_id, app, action, count(*) as n, min(created_at) as first_at, max(created_at) as last_at
    from activity_event
    where organization_id = ${organizationId} and outcome = 'success'${userFilter}${notViewAs}
    group by user_id, app, action`);
  return rows.map((r) => ({
    userId: String(r.user_id),
    app: String(r.app),
    action: String(r.action),
    count: Number(r.n),
    firstAt: Number(r.first_at),
    lastAt: Number(r.last_at),
  }));
}

/** Seneste handlinger (tidslinje) for en skole, evt. én bruger/app. */
export async function listActivity(opts: {
  organizationId: string;
  userId?: string;
  app?: string;
  since?: Date;
  limit?: number;
}): Promise<ActivityEvent[]> {
  const conds = [eq(activityEvent.organizationId, opts.organizationId)];
  if (opts.userId) conds.push(eq(activityEvent.userId, opts.userId));
  if (opts.app) conds.push(eq(activityEvent.app, opts.app));
  if (opts.since) conds.push(gte(activityEvent.createdAt, opts.since));
  return db
    .select()
    .from(activityEvent)
    .where(and(...conds))
    .orderBy(desc(activityEvent.createdAt))
    .limit(Math.min(opts.limit ?? 100, 1000));
}

/** Handlinger pr. dansk dag (til graf), seneste `days` dage. */
export async function activityByDay(
  organizationId: string,
  days: number,
  userId?: string,
): Promise<Array<{ day: string; actions: number }>> {
  const since = Date.now() - days * 86_400_000;
  const userFilter = userId ? sql` and user_id = ${userId}` : sql``;
  const rows = await db.all<Row>(sql`
    select ${eventDay} as day, count(*) as actions
    from activity_event
    where organization_id = ${organizationId} and created_at >= ${since}${userFilter}${notViewAs}
    group by day order by day`);
  return rows.map((r) => ({ day: String(r.day), actions: Number(r.actions) }));
}

/** Seneste login pr. bruger (fra sessionstabellen og auth_event). */
export async function lastSignInByUser(userIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!userIds.length) return out;
  const list = sql.join(userIds.map((u) => sql`${u}`), sql`, `);
  const rows = await db.all<Row>(sql`
    select user_id, max(at) as at from (
      select user_id, max(created_at) as at from session where user_id in (${list}) group by user_id
      union all
      select user_id, max(created_at) as at from auth_event
        where action like 'auth.sign_in.%' and outcome = 'success' and user_id in (${list}) group by user_id
    ) group by user_id`);
  for (const r of rows) if (r.at != null) out.set(String(r.user_id), Number(r.at));
  return out;
}
