import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "activity-db-"));
process.env.SIMULANT_AUTH_DB_URL = `file:${join(dir, "auth.db")}`;
process.env.SIMULANT_AUTH_DB_TOKEN = "test";
// Som en server i UTC, uanset hvor testen kører.
process.env.TZ = "UTC";

const { db } = await import("./db");
const { migrate } = await import("drizzle-orm/libsql/migrator");
await migrate(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
const { sql } = await import("drizzle-orm");
const { activityByDay, getAppStats, recordActivity, recordPresence } = await import("./activity");
const { danishDay, danishDaySql, sanitizeMetadata } = await import("./activity-logic");
const { resetViewAsCaches } = await import("./view-as-server");

const event = (user: string, iso: string) =>
  db.run(sql`insert into activity_event (app, action, user_id, organization_id, created_at) values ('nordbank', 'transfer.sent', ${user}, 'org1', ${Date.parse(iso)})`);
const presence = (user: string, iso: string) =>
  recordPresence({ app: "nordbank", userId: user, organizationId: "org1" }, Date.parse(iso));
const days = async (user: string) => (await getAppStats("org1", user))[0]?.activeDays;

test("aktive dage er forskellige datoer på tværs af handlinger og tilstedeværelse", async () => {
  await event("a", "2026-12-07T10:00:00Z");
  await presence("a", "2026-12-08T10:00:00Z");
  assert.equal(await days("a"), 2);
  // Samme dag i begge kilder tæller én gang.
  await event("a", "2026-12-08T12:00:00Z");
  assert.equal(await days("a"), 2);
  await presence("b", "2026-12-08T10:00:00Z");
  assert.equal(await days("b"), 1);
  await event("c", "2026-12-08T10:00:00Z");
  assert.equal(await days("c"), 1);
});

test("handlinger lige efter midnat hører til den danske dag, ikke til dagen før i UTC", async () => {
  await event("n", "2026-12-08T23:30:00Z"); // 00:30 dansk den 9.
  await event("n", "2026-12-09T09:00:00Z");
  await presence("n", "2026-12-09T09:00:00Z");
  assert.equal(await days("n"), 1);
  assert.deepEqual(await activityByDay("org1", 100_000, "n"), [{ day: "2026-12-09", actions: 2 }]);
});

test("danishDaySql giver samme dag som danishDay, også omkring skift til og fra sommertid", async () => {
  const at: number[] = [];
  for (const y of [2024, 2025, 2026, 2027, 2028]) {
    for (const [from, to] of [[`${y}-03-23`, `${y}-04-02`], [`${y}-10-23`, `${y}-11-02`], [`${y}-12-30`, `${y + 1}-01-02`], [`${y}-06-30`, `${y}-07-02`]]) {
      for (let t = Date.parse(`${from}T00:00:00Z`); t < Date.parse(`${to}T00:00:00Z`); t += 30 * 60_000) at.push(t - 1, t);
    }
  }
  const rows = await db.all<{ t: number; day: string }>(
    sql`select value as t, ${sql.raw(danishDaySql("value"))} as day from json_each(${JSON.stringify(at)})`);
  assert.equal(rows.length, at.length);
  assert.deepEqual(rows.filter((r) => r.day !== danishDay(Number(r.t))), []);
});

test("mærket fra Vis som rolle overlever afkortning af store metadata", async () => {
  const big = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`felt${i}`, "x".repeat(400)]));
  assert.equal(sanitizeMetadata(big), '{"truncated":true}');
  assert.deepEqual(JSON.parse(sanitizeMetadata({ ...big, viewAsRole: "student" })!), { truncated: true, viewAsRole: "student" });
  // Kun en gyldig rolle bevares.
  assert.equal(sanitizeMetadata({ ...big, viewAsRole: "noget" }), '{"truncated":true}');

  resetViewAsCaches();
  await db.run(sql`insert into user (id, name, email, email_verified, created_at, updated_at, role) values ('sa', 'sa', 'sa@test.dk', 1, 1, 1, 'admin')`);
  await db.run(sql`insert into session (id, token, user_id, expires_at, created_at, updated_at) values ('s1', 't1', 'sa', ${Date.now() + 1e7}, 1, 1)`);
  await db.run(sql`insert into view_as (session_id, user_id, role, created_at) values ('s1', 'sa', 'student', 1)`);
  await recordActivity({ app: "nordbank", action: "transfer.sent", userId: "sa", organizationId: "org1", metadata: big });
  assert.equal((await db.all(sql`select id from activity_event where user_id = 'sa'`)).length, 1);
  assert.deepEqual(await getAppStats("org1", "sa"), []);
});
