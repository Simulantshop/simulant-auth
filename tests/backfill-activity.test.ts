import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Kører hele scriptet mod lokale SQLite-filer bag en efterligning af libsql's /v2/pipeline.
const root = join(import.meta.dir, "..");
const dir = mkdtempSync(join(tmpdir(), "backfill-"));
let dbs: Record<string, Client> = {};
let requests = 0;
/** Holder opslaget af eksisterende kilder tilbage, til så mange kørsler er nået dertil. */
let barrier: { need: number; waiting: Array<() => void> } | null = null;

const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(req) {
    requests++;
    const db = dbs[new URL(req.url).pathname.split("/")[1]];
    const body = (await req.json()) as { requests: Array<{ type: string; stmt?: { sql: string; args?: Array<{ type: string; value?: unknown }> } }> };
    const results = [];
    for (const r of body.requests) {
      if (r.type !== "execute" || !r.stmt) { results.push({ type: "ok", response: { type: "close" } }); continue; }
      try {
        const args = (r.stmt.args ?? []).map((a) => (a.type === "null" ? null : a.type === "integer" ? Number(a.value) : (a.value as string | number)));
        const res = await db.execute({ sql: r.stmt.sql, args });
        if (barrier && r.stmt.sql.includes("as s from activity_event")) {
          const b = barrier;
          await new Promise<void>((go) => { b.waiting.push(go); if (b.waiting.length >= b.need) b.waiting.forEach((g) => g()); });
        }
        const cell = (v: unknown) => (v == null ? { type: "null" } : typeof v === "number" ? { type: Number.isInteger(v) ? "integer" : "float", value: Number.isInteger(v) ? String(v) : v } : { type: "text", value: String(v) });
        results.push({ type: "ok", response: { result: { cols: res.columns.map((name) => ({ name })), rows: res.rows.map((row) => res.columns.map((_, i) => cell(row[i]))) } } });
      } catch (err) {
        results.push({ type: "error", error: { message: (err as Error).message } });
      }
    }
    return Response.json({ results });
  },
});
afterAll(() => { server.stop(true); rmSync(dir, { recursive: true, force: true }); });

let n = 0;
beforeEach(async () => {
  n++;
  requests = 0;
  barrier = null;
  dbs = { auth: createClient({ url: `file:${join(dir, `auth${n}.db`)}` }), efforsikring: createClient({ url: `file:${join(dir, `ef${n}.db`)}` }) };
  const ddl = readFileSync(join(root, "scripts/create-activity-tables.cjs"), "utf8");
  for (const [, sql] of ddl.matchAll(/`(CREATE [\s\S]*?)`/gi)) await dbs.auth.execute(sql);
  await dbs.auth.executeMultiple(`
    create table user (id text, email text, name text, role text);
    create table organization (id text, name text);
    create table member (user_id text, organization_id text, role text);
    insert into user values ('u1', 'elev@test.dk', 'Elev', 'user');
    insert into organization values ('org1', 'Skole');
    insert into member values ('u1', 'org1', 'student');`);
  await dbs.efforsikring.executeMultiple(`
    create table audit_log (id integer, action text, actor_user_id text, actor_email text, entity text, entity_id text, created_at integer);
    create table policies (id integer, school_id integer, policy_number text, created_at integer, cancelled_at integer);
    create table damage_reports (id integer, school_id integer, report_number text);
    create table damage_report_attachments (report_id integer, uploaded_by_user_id text);
    create table schools (id integer, stack_team_id text);
    insert into schools values (1, 'org1');
    insert into policies values (1, 1, 'P1', 1760000000000, null), (2, 1, 'P2', 1770000000000, null);
    insert into audit_log values
      (1, 'policy.create', 'u1', null, 'policy', '1', 1760000000000),
      (2, 'policy.create', 'u1', null, 'policy', '2', 1770000000000);`);
});

async function run(...args: string[]) {
  const url = `http://127.0.0.1:${server.port}`;
  const p = Bun.spawn([process.execPath, "scripts/backfill-activity.ts", ...args], {
    cwd: root, stdout: "pipe", stderr: "pipe",
    env: { PATH: process.env.PATH ?? "", HOME: "/tmp", DB_AUTH_URL: `${url}/auth`, DB_EFFORSIKRING_URL: `${url}/efforsikring`, BACKUP_DIR: join(dir, "backup") },
  });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}
const rows = async () =>
  (await dbs.auth.execute("select app, action, metadata from activity_event order by id")).rows.map((r) => ({ app: r.app, action: r.action, ...JSON.parse(String(r.metadata ?? "{}")) }));

test("EF Forsikring importeres som efforsikring, med den gamle kildenøgle og et run-id", async () => {
  expect((await run("--app", "insurance", "--apply")).code).toBe(0);
  const got = await rows();
  expect(got.map((r) => [r.app, r.source])).toEqual([["efforsikring", "insurance:audit_log:1"], ["efforsikring", "insurance:audit_log:2"]]);
  expect(got[0].run).toBeString();
  // Gentagelse skriver intet.
  await run("--app", "efforsikring", "--apply");
  expect((await rows()).length).toBe(2);
});

test("det, der er importeret under det gamle navn, importeres ikke igen, og grænsen følger appens live-rækker", async () => {
  await dbs.auth.execute(`insert into activity_event (app, action, user_id, organization_id, metadata, created_at) values
    ('insurance', 'policy.create', 'u1', 'org1', '{"backfill":true,"source":"insurance:audit_log:1"}', 1760000000000),
    ('efforsikring', 'policy.create', 'u1', 'org1', null, 1769999999999)`);
  await run("--app", "efforsikring", "--apply");
  expect((await rows()).length).toBe(2); // række 2 er efter første live-række og tæller allerede dér
});

test("to samtidige kørsler skriver hver handling én gang", async () => {
  barrier = { need: 2, waiting: [] };
  const both = await Promise.all([run("--app", "efforsikring", "--apply"), run("--app", "efforsikring", "--apply")]);
  expect(both.map((r) => r.code)).toEqual([0, 0]);
  expect((await rows()).map((r) => r.source).sort()).toEqual(["insurance:audit_log:1", "insurance:audit_log:2"]);
});

test("den udskrevne tilbagerulning fjerner kun den ene kørsel", async () => {
  await dbs.auth.execute(`insert into activity_event (app, action, user_id, organization_id, metadata, created_at)
    values ('nordbank', 'transfer.sent', 'u1', 'org1', '{"backfill":true,"source":"nordbank:x:1"}', 1)`);
  const { out } = await run("--app", "efforsikring", "--apply");
  const sql = /(delete from activity_event where .*)/.exec(out)?.[1];
  expect(sql).toBeString();
  await dbs.auth.execute(sql!);
  expect((await rows()).map((r) => r.source)).toEqual(["nordbank:x:1"]);
});

test("fejler en app, slutter kørslen med fejlkode og navnet på appen", async () => {
  await dbs.efforsikring.execute("drop table audit_log");
  const { code, err } = await run("--app", "efforsikring");
  expect(code).toBe(1);
  expect(err).toContain("Ikke læst (mangler i importen): efforsikring");
});

test.each([["--apply", "--app"], ["--app", "--apply"], ["--apply", "--app", "nordbnak"], ["--apply", "--app=nordbank"], ["--apply", "--app", ""]])(
  "ugyldige argumenter afvises, før en database kontaktes: %s %s %s", async (...args) => {
    const { code } = await run(...args.filter((a) => a !== undefined));
    expect(code).toBe(1);
    expect(requests).toBe(0);
  });
