/**
 * Backfill af elevaktivitet (activity_event) fra appernes egen historik,
 * så My Simulant (fremgang, rangliste, Elever) også tæller det eleverne
 * har lavet før den fælles logning startede 4/12-2026.
 *
 * Kører med bun uden afhængigheder (libsql over HTTP /v2/pipeline):
 *
 *   bun scripts/backfill-activity.ts                 # dry-run, alle apps
 *   bun scripts/backfill-activity.ts --app nordbank  # dry-run, én app
 *   bun scripts/backfill-activity.ts --samples 5     # vis eksempler
 *   bun scripts/backfill-activity.ts --apply         # skriv (tager backup først)
 *
 * Env: DB_AUTH_URL/DB_AUTH_TOKEN og DB_<APP>_URL/DB_<APP>_TOKEN (fx
 * DB_NORDBANK_URL). BACKUP_DIR (standard /root/backups) til backup.
 *
 * Regler: kun outcome success, kun rækker med kendt bruger OG kendt
 * organisation i auth, kun handlinger fra før appens første live-række
 * (så intet tælles dobbelt), og hver række får metadata
 * {"backfill":true,"source":"<app>:<tabel>:<id>"}. Idempotent: kilder der
 * allerede findes springes over. Rul tilbage med:
 *
 *   delete from activity_event where json_extract(metadata,'$.backfill')=1
 */
import { mkdirSync, statfsSync, writeFileSync } from "node:fs";
import { ACTION_PATTERN, sanitizeMetadata } from "../src/activity-logic";
import { EXTRACTORS } from "./backfill-activity/index";
import type { AuthUser, BackfillEvent, Ctx, Row } from "./backfill-activity/types";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(n);
const opt = (n: string) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const APPLY = flag("--apply");
const ONLY = opt("--app")?.split(",");
const SAMPLES = Number(opt("--samples") ?? 0);
const BATCH = 200;

// ---------- libsql over HTTP ----------
type Arg = { type: "null" } | { type: "integer"; value: string } | { type: "float"; value: number } | { type: "text"; value: string };
function toArg(v: unknown): Arg {
  if (v == null) return { type: "null" };
  if (typeof v === "number") return Number.isInteger(v) ? { type: "integer", value: String(v) } : { type: "float", value: v };
  if (typeof v === "bigint") return { type: "integer", value: String(v) };
  if (typeof v === "boolean") return { type: "integer", value: v ? "1" : "0" };
  return { type: "text", value: String(v) };
}
function dbConf(name: string) {
  const key = name.toUpperCase().replace(/-/g, "_");
  const url = process.env[`DB_${key}_URL`];
  if (!url) throw new Error(`DB_${key}_URL mangler`);
  return { url: url.replace(/^libsql:\/\//, "https://"), token: process.env[`DB_${key}_TOKEN`] };
}
async function pipeline(name: string, stmts: Array<{ sql: string; args?: unknown[] }>): Promise<Row[][]> {
  const { url, token } = dbConf(name);
  const res = await fetch(`${url}/v2/pipeline`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({
      requests: [...stmts.map((s) => ({ type: "execute", stmt: { sql: s.sql, args: (s.args ?? []).map(toArg) } })), { type: "close" }],
    }),
  });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const body = (await res.json()) as { results: Array<{ type: string; error?: { message: string }; response?: { result: { cols: Array<{ name: string }>; rows: Array<Array<{ type: string; value?: unknown }>> } } }> };
  return stmts.map((_, i) => {
    const r = body.results[i];
    if (r.type !== "ok") throw new Error(`${name}: ${r.error?.message ?? "fejl"} i ${stmts[i].sql.slice(0, 120)}`);
    const { cols, rows } = r.response!.result;
    return rows.map((row) => Object.fromEntries(row.map((v, j) => [cols[j].name, v.type === "null" ? null : v.type === "integer" ? Number(v.value) : v.value])));
  });
}
const query = async (name: string, sql: string, args?: unknown[]) => (await pipeline(name, [{ sql, args }]))[0];

// ---------- tid ----------
export function toMs(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number" || (typeof v === "string" && /^\d+(\.\d+)?$/.test(v))) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }
  if (typeof v === "string") {
    // SQLite CURRENT_TIMESTAMP ("YYYY-MM-DD HH:MM:SS") er UTC uden zone.
    const s = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v) ? v.replace(" ", "T") + "Z" : v;
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  if (v instanceof Date) return v.getTime();
  return null;
}

// ---------- auth-opslag ----------
async function loadAuth() {
  const [users, orgs, members] = await pipeline("auth", [
    { sql: "select id, email, name, role from user" },
    { sql: "select id, name from organization" },
    { sql: "select user_id, organization_id, role from member" },
  ]);
  const byId = new Map<string, AuthUser & { role: string | null }>();
  const byEmail = new Map<string, AuthUser>();
  for (const u of users) {
    const au = { id: String(u.id), email: String(u.email), name: (u.name as string) ?? null, role: (u.role as string) ?? null };
    byId.set(au.id, au);
    byEmail.set(au.email.trim().toLowerCase(), au);
  }
  const orgNames = new Map(orgs.map((o) => [String(o.id), String(o.name)]));
  const roles = new Map<string, string>();
  const userOrgs = new Map<string, string[]>();
  for (const m of members) {
    roles.set(`${m.user_id}\u0000${m.organization_id}`, String(m.role));
    userOrgs.set(String(m.user_id), [...(userOrgs.get(String(m.user_id)) ?? []), String(m.organization_id)]);
  }
  return { byId, byEmail, orgNames, roles, userOrgs };
}

function roleFor(auth: Awaited<ReturnType<typeof loadAuth>>, userId: string, orgId: string): string | null {
  if (auth.byId.get(userId)?.role === "superadmin") return "superadmin";
  const r = auth.roles.get(`${userId}\u0000${orgId}`);
  if (!r) return null;
  if (r === "admin" || r === "owner") return "workspace_admin";
  return r;
}

/** Extractorens metadata + backfill/source; falder tilbage til kun de to, hvis den bliver for stor. */
function backfillMetadata(e: { metadata?: Record<string, unknown>; source: string }): string {
  const full = sanitizeMetadata({ ...(e.metadata ?? {}), backfill: true, source: e.source })!;
  return JSON.parse(full).source === e.source ? full : JSON.stringify({ backfill: true, source: e.source });
}

// ---------- main ----------
type Skip = "no_user" | "no_org" | "bad_action" | "bad_time" | "after_cutoff" | "exists" | "duplicate";

async function main() {
  const started = Date.now();
  const auth = await loadAuth();
  const existing = new Set(
    (await query("auth", "select json_extract(metadata,'$.source') as s from activity_event where json_extract(metadata,'$.backfill')=1")).map((r) => String(r.s)),
  );
  // Første live-række pr. app: backfill tager kun det, der skete før.
  const firstLive = new Map(
    (await query("auth", "select app, min(created_at) as t from activity_event where coalesce(json_extract(metadata,'$.backfill'),0)<>1 group by app")).map((r) => [String(r.app), Number(r.t)]),
  );

  const toInsert: Array<BackfillEvent & { app: string; role: string | null }> = [];
  const summary: Record<string, unknown>[] = [];
  const seen = new Set<string>();

  for (const ex of EXTRACTORS) {
    if (ONLY && !ONLY.includes(ex.app) && !ONLY.includes(ex.db)) continue;
    const ctx: Ctx = {
      q: (sql, args) => query(ex.db, sql, args),
      qDb: (db, sql, args) => query(db, sql, args),
      userById: (id) => (id == null ? undefined : auth.byId.get(String(id))),
      userByEmail: (e) => (typeof e === "string" ? auth.byEmail.get(e.trim().toLowerCase()) : undefined),
      orgExists: (id) => id != null && auth.orgNames.has(String(id)),
      memberRole: (u, o) => auth.roles.get(`${u}\u0000${o}`),
      orgsOfUser: (u) => auth.userOrgs.get(u) ?? [],
      ms: toMs,
    };
    let events: BackfillEvent[];
    try {
      events = await ex.run(ctx);
    } catch (err) {
      console.error(`!! ${ex.app}: extractor fejlede: ${(err as Error).message}`);
      summary.push({ app: ex.app, error: (err as Error).message });
      continue;
    }
    const cutoff = firstLive.get(ex.app) ?? started;
    const skips: Partial<Record<Skip, number>> = {};
    const kept: typeof toInsert = [];
    for (const e of events) {
      const source = `${ex.app}:${e.source}`;
      let why: Skip | null = null;
      if (!ACTION_PATTERN.test(e.action)) why = "bad_action";
      else if (!e.userId || !auth.byId.has(e.userId)) why = "no_user";
      else if (!e.organizationId || !auth.orgNames.has(e.organizationId)) why = "no_org";
      else if (!Number.isFinite(e.createdAt) || e.createdAt < Date.UTC(2023, 0, 1)) why = "bad_time";
      else if (e.createdAt >= cutoff) why = "after_cutoff";
      else if (existing.has(source)) why = "exists";
      else if (seen.has(source)) why = "duplicate";
      if (why) {
        skips[why] = (skips[why] ?? 0) + 1;
        continue;
      }
      seen.add(source);
      const u = auth.byId.get(e.userId)!;
      kept.push({ ...e, source, app: ex.app, userEmail: e.userEmail ?? u.email, userName: e.userName ?? u.name, role: roleFor(auth, e.userId, e.organizationId) });
    }
    toInsert.push(...kept);
    const actions: Record<string, number> = {};
    for (const k of kept) actions[k.action] = (actions[k.action] ?? 0) + 1;
    const times = kept.map((k) => k.createdAt);
    const fmt = (t: number) => new Date(t).toISOString().slice(0, 10);
    const s = {
      app: ex.app,
      raw: events.length,
      events: kept.length,
      users: new Set(kept.map((k) => k.userId)).size,
      students: new Set(kept.filter((k) => k.role === "student").map((k) => k.userId)).size,
      orgs: new Set(kept.map((k) => k.organizationId)).size,
      from: times.length ? fmt(Math.min(...times)) : null,
      to: times.length ? fmt(Math.max(...times)) : null,
      cutoff: new Date(cutoff).toISOString(),
      skipped: skips,
      actions: Object.fromEntries(Object.entries(actions).sort((a, b) => b[1] - a[1])),
    };
    summary.push(s);
    console.log(JSON.stringify(s));
    if (SAMPLES) {
      for (const k of kept.slice(0, SAMPLES)) console.log("  eks:", new Date(k.createdAt).toISOString(), k.action, k.userEmail, auth.orgNames.get(k.organizationId), k.role, k.source);
    }
  }

  console.log(`\nI alt: ${toInsert.length} nye rækker (${APPLY ? "SKRIVES" : "dry-run"})`);
  if (!APPLY || !toInsert.length) return;

  // Backup af hele activity_event før skrivning.
  const dir = process.env.BACKUP_DIR ?? "/root/backups";
  mkdirSync(dir, { recursive: true });
  const fs = statfsSync(dir);
  const freeGb = (fs.bavail * fs.bsize) / 1e9;
  if (freeGb < 1) throw new Error(`for lidt fri plads i ${dir}: ${freeGb.toFixed(1)} GB`);
  // Sidevis: hele tabellen er for stor til ét HTTP-svar.
  const all: Row[] = [];
  for (let after = 0; ; ) {
    const page = await query("auth", "select * from activity_event where id > ? order by id limit 5000", [after]);
    all.push(...page);
    if (page.length < 5000) break;
    after = Number(page[page.length - 1].id);
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const file = `${dir}/activity_event-${stamp}.json`;
  writeFileSync(file, JSON.stringify(all));
  console.log(`Backup: ${file} (${all.length} rækker, ${freeGb.toFixed(1)} GB fri)`);

  const cols = "app, action, outcome, user_id, user_email, user_name, organization_id, role, target_type, target_id, target_label, metadata, created_at";
  let done = 0;
  for (let i = 0; i < toInsert.length; i += BATCH) {
    const chunk = toInsert.slice(i, i + BATCH);
    const args: unknown[] = [];
    for (const e of chunk) {
      args.push(
        e.app,
        e.action,
        "success",
        e.userId,
        e.userEmail ?? null,
        e.userName ?? null,
        e.organizationId,
        e.role,
        e.target?.type ?? null,
        e.target?.id != null ? String(e.target.id) : null,
        e.target?.label ? String(e.target.label).slice(0, 200) : null,
        // backfill/source sidst, så de ikke kan overskrives af extractorens metadata.
        backfillMetadata(e),
        Math.round(e.createdAt),
      );
    }
    const values = chunk.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?)").join(",");
    await pipeline("auth", [{ sql: `insert into activity_event (${cols}) values ${values}`, args }]);
    done += chunk.length;
    if (done % 2000 < BATCH) console.log(`  skrevet ${done}/${toInsert.length}`);
  }
  console.log(`Færdig: ${done} rækker skrevet.`);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
