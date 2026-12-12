/**
 * "Vis som rolle" på serveren. Apps kalder `getViewAs`/`getEffectiveRole` ét sted: der hvor de i dag
 * bestemmer brugerens rolle i den aktive skole. Se docs/view-as.md.
 *
 * Importerer kun databasen (ikke den fælles `auth`), så apps med egen Better-Auth-instans kan bruge
 * modulet (`@simulant/auth/view-as-server`). Fejl (fx at tabellen endnu ikke findes) giver altid
 * brugerens egen rolle; visningen kan aldrig låse nogen ude eller give mere adgang.
 */
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "./db";
import { member, session as sessionTable, user as userTable } from "./schema";
import { viewAs } from "./view-as-schema";
import {
  effectiveRole,
  hasViewAsHint,
  isViewAsRole,
  isViewAsSuperadmin,
  type ViewAsRole,
} from "./view-as-logic";

export * from "./view-as-logic";

/** Det apps skal give: sessionen fra getSession (kun id'er og user.role bruges). */
export interface ViewAsSessionLike {
  session: { id: string };
  user: { id: string; role?: string | null };
}

type HeadersLike = Pick<Headers, "get">;

// --- Hvem er superadmin (cache) ----------------------------------------------------------------
// Mængden er lille (en håndfuld brugere) og ændres sjældent. Én forespørgsel pr. minut pr. proces,
// så almindelige brugere aldrig koster et ekstra opslag.

const SUPERADMIN_TTL_MS = 60_000;
let superadminCache: { ids: Set<string>; at: number } | null = null;

async function loadSuperadminIds(): Promise<Set<string>> {
  const now = Date.now();
  if (superadminCache && now - superadminCache.at < SUPERADMIN_TTL_MS) return superadminCache.ids;
  try {
    const rows = await db.all<{ id: string }>(sql`
      select user_id as id from member where role = 'superadmin'
      union select id from user where role = 'admin'`);
    const ids = new Set(rows.map((r) => String(r.id)));
    superadminCache = { ids, at: now };
    return ids;
  } catch (err) {
    console.error("[@simulant/auth] view-as: superadmin-opslag fejlede:", err instanceof Error ? err.message : String(err));
    return superadminCache?.ids ?? new Set();
  }
}

/** Kun til tests. */
export function resetViewAsCaches(): void {
  superadminCache = null;
}

/**
 * Om brugeren er en rigtig superadmin (member.role 'superadmin' i en skole eller user.role 'admin').
 * `fresh` springer cachen over (bruges af endpointet, der ændrer noget).
 */
export async function isSuperadminForViewAs(userId: string, opts: { userRole?: string | null; fresh?: boolean } = {}): Promise<boolean> {
  if (!userId) return false;
  if (opts.userRole === "admin") return true;
  if (!opts.fresh) return (await loadSuperadminIds()).has(userId);
  const memberRows = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.role, "superadmin")))
    .limit(1);
  const [u] = await db.select({ role: userTable.role }).from(userTable).where(eq(userTable.id, userId)).limit(1);
  return isViewAsSuperadmin({ memberRoles: memberRows.map((r) => r.role), userRole: u?.role ?? null });
}

// --- Læs/skriv visningen -----------------------------------------------------------------------

/** Visningen på en session (null = egen rolle eller fejl). */
export async function readViewAs(sessionId: string): Promise<{ userId: string; role: ViewAsRole } | null> {
  if (!sessionId) return null;
  try {
    const [row] = await db
      .select({ userId: viewAs.userId, role: viewAs.role })
      .from(viewAs)
      .where(eq(viewAs.sessionId, sessionId))
      .limit(1);
    return row && isViewAsRole(row.role) ? { userId: row.userId, role: row.role } : null;
  } catch (err) {
    console.error("[@simulant/auth] view-as: læsning fejlede:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** Gemmer (eller rydder med role = null) visningen på en session. Kaster ved databasefejl. */
export async function writeViewAs(input: {
  sessionId: string;
  userId: string;
  role: ViewAsRole | null;
  organizationId?: string | null;
}): Promise<void> {
  if (input.role == null) {
    await db.delete(viewAs).where(eq(viewAs.sessionId, input.sessionId));
    return;
  }
  await db
    .insert(viewAs)
    .values({
      sessionId: input.sessionId,
      userId: input.userId,
      role: input.role,
      organizationId: input.organizationId ?? null,
      createdAt: new Date(),
    })
    .onConflictDoUpdate({
      target: viewAs.sessionId,
      set: { role: input.role, organizationId: input.organizationId ?? null, createdAt: new Date() },
    });
}

/**
 * Visningen for en bruger, når kun bruger-id'et kendes (aktivitet, guides). Almindelige brugere
 * koster ikke et opslag (superadmin-cachen). Har superadminen flere sessioner, gælder den nyeste
 * gyldige visning.
 */
export async function viewAsRoleForUser(userId: string): Promise<ViewAsRole | null> {
  if (!userId) return null;
  if (!(await loadSuperadminIds()).has(userId)) return null;
  try {
    const [row] = await db
      .select({ role: viewAs.role })
      .from(viewAs)
      .innerJoin(sessionTable, eq(sessionTable.id, viewAs.sessionId))
      .where(and(eq(viewAs.userId, userId), gt(sessionTable.expiresAt, new Date())))
      .orderBy(desc(viewAs.createdAt))
      .limit(1);
    return row && isViewAsRole(row.role) ? row.role : null;
  } catch (err) {
    console.error("[@simulant/auth] view-as: brugeropslag fejlede:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

// --- Til apps ----------------------------------------------------------------------------------

export interface ViewAsState<R extends string | null | undefined = string | null | undefined> {
  /** Rollen appen skal bruge i resten af forespørgslen. */
  role: R | ViewAsRole;
  /** Brugerens rigtige rolle (som appen gav den). */
  realRole: R;
  /** Den valgte visning, eller null (egen rolle). */
  viewAsRole: ViewAsRole | null;
  /** Om brugeren må skifte visning (vis <ViewAsSwitcher/>). */
  canViewAs: boolean;
}

/**
 * Hele visnings-tilstanden for forespørgslen. `realRole` er rollen appen selv har fundet
 * (member.role i den aktive skole, evt. efter effectiveShopRole). Giv gerne `headers`: uden
 * hint-cookien slås visningen ikke op i databasen.
 */
export async function getViewAs<R extends string | null | undefined>(opts: {
  session: ViewAsSessionLike | null | undefined;
  realRole: R;
  headers?: HeadersLike | null;
}): Promise<ViewAsState<R>> {
  const { session, realRole } = opts;
  const base: ViewAsState<R> = { role: realRole, realRole, viewAsRole: null, canViewAs: false };
  const userId = session?.user?.id;
  const sessionId = session?.session?.id;
  if (!userId || !sessionId) return base;
  let canViewAs = false;
  try {
    canViewAs =
      realRole === "superadmin" ||
      (await isSuperadminForViewAs(userId, { userRole: session.user.role ?? null }));
  } catch {
    canViewAs = false;
  }
  if (!canViewAs) return base;
  if (opts.headers && !hasViewAsHint(opts.headers.get("cookie"))) return { ...base, canViewAs };
  const row = await readViewAs(sessionId);
  if (!row || row.userId !== userId) return { ...base, canViewAs };
  return {
    role: effectiveRole({ realRole, viewAsRole: row.role, isSuperadmin: true }),
    realRole,
    viewAsRole: row.role,
    canViewAs,
  };
}

/** Kort form: rollen appen skal bruge. Brug den, hvor appen i dag bestemmer rollen. */
export async function getEffectiveRole<R extends string | null | undefined>(
  session: ViewAsSessionLike | null | undefined,
  realRole: R,
  headers?: HeadersLike | null,
): Promise<R | ViewAsRole> {
  return (await getViewAs({ session, realRole, headers })).role;
}

/** Den valgte visning, hvis brugeren er superadmin og ser som en anden rolle; ellers null. */
export async function isViewingAs(
  session: ViewAsSessionLike | null | undefined,
  headers?: HeadersLike | null,
): Promise<ViewAsRole | null> {
  // realRole null: superadmin-status skal komme fra databasen, ikke fra kalderen.
  return (await getViewAs({ session, realRole: null, headers })).viewAsRole;
}

// --- Hjælper til apps med et separat superadmin-flag -------------------------------------------

export interface AppViewAs<R extends string | null | undefined> {
  /** Rollen appen skal bruge (visningen, hvis en superadmin ser som en anden rolle). */
  role: R | ViewAsRole | "superadmin";
  /** Appens superadmin-flag efter visningen: altid false, mens man ser som en anden rolle. */
  isSuperadmin: boolean;
  /** Den valgte visning, eller null. */
  viewAsRole: ViewAsRole | null;
  /** Om vælgeren skal vises (kun rigtige superadmins; samme regel som endpointet). */
  canViewAs: boolean;
}

/**
 * Til apps, der giver platformens superadmins adgang via et flag (fx `isPlatformSuperadmin`) i
 * stedet for en rolle i skolen. Mens superadminen ser som en anden rolle, får appen præcis den
 * rolle (også i skoler, hvor superadminen ikke er medlem) og flaget slås fra, så siderne opfører
 * sig som for rollen. `canViewAs` kommer altid fra databasen (samme regel som endpointet).
 */
export async function getAppViewAs<R extends string | null | undefined>(opts: {
  session: ViewAsSessionLike | null | undefined;
  /** Brugerens rolle i den aktive skole (member.role), eller null. */
  memberRole: R;
  /** Appens eget superadmin-flag. */
  isSuperadmin: boolean;
  headers?: HeadersLike | null;
}): Promise<AppViewAs<R>> {
  const realRole = (opts.isSuperadmin ? "superadmin" : opts.memberRole) as R | "superadmin";
  const base: AppViewAs<R> = { role: realRole, isSuperadmin: opts.isSuperadmin, viewAsRole: null, canViewAs: false };
  const userId = opts.session?.user?.id;
  if (!userId || !opts.session?.session?.id) return base;
  let canViewAs = false;
  try {
    canViewAs = await isSuperadminForViewAs(userId, { userRole: opts.session.user.role ?? null });
  } catch {
    canViewAs = false;
  }
  if (!canViewAs) return base;
  const va = await getViewAs({ session: opts.session, realRole, headers: opts.headers });
  if (!va.viewAsRole) return { ...base, canViewAs };
  return { role: va.role, isSuperadmin: false, viewAsRole: va.viewAsRole, canViewAs };
}
