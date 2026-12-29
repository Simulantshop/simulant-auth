import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Lokal SQLite-fil i stedet for auth-databasen; tabellen oprettes med selve migrationen.
const dir = mkdtempSync(join(tmpdir(), "onboarding-"));
process.env.SIMULANT_AUTH_DB_URL = `file:${join(dir, "auth.db")}`;
process.env.SIMULANT_AUTH_DB_TOKEN = "test";

const { db } = await import("./db");
const { getOnboarding, getOnboardingForUsers, markSystemClosed, markSystemCompleted, markSystemStarted } = await import("./onboarding-server");
const { sql } = await import("drizzle-orm");

const migration = readFileSync(new URL("../drizzle/0004_onboarding_progress.sql", import.meta.url), "utf8");
// Minimal user-tabel til fremmednøglen (libsql håndhæver foreign keys).
await db.run(sql.raw("CREATE TABLE `user` (`id` text PRIMARY KEY NOT NULL)"));
await db.run(sql.raw("INSERT INTO `user` (`id`) VALUES ('u1'), ('u2'), ('u3'), ('c1'), ('c2'), ('c3')"));
await db.run(sql.raw(migration));

test.after(() => rmSync(dir, { recursive: true, force: true }));

test("started is recorded but not completed; completed sticks; replay does not undo it", async () => {
  await markSystemStarted("u1", "my");
  let rows = await getOnboarding("u1");
  assert.equal(rows?.length, 1);
  assert.equal(rows?.[0].completedAt, null);

  await markSystemCompleted("u1", "my");
  rows = await getOnboarding("u1");
  assert.ok(rows?.[0].completedAt instanceof Date);

  await markSystemStarted("u1", "my");
  rows = await getOnboarding("u1");
  assert.ok(rows?.[0].completedAt instanceof Date, "replay keeps completion");
});

test("completing without a start row works and version never goes down", async () => {
  await markSystemCompleted("u2", "nordbank", 2);
  await markSystemCompleted("u2", "nordbank", 1);
  const rows = await getOnboarding("u2");
  assert.equal(rows?.[0].version, 2);
  assert.deepEqual(await getOnboarding("nobody"), []);
});

test("progress is deleted with the user", async () => {
  await markSystemCompleted("u3", "my");
  await db.run(sql.raw("DELETE FROM `user` WHERE `id` = 'u3'"));
  assert.deepEqual(await getOnboarding("u3"), []);
});

test("invalid input is rejected before touching the database", async () => {
  await assert.rejects(markSystemCompleted("", "my"));
  await assert.rejects(markSystemCompleted("u3", "../etc"));
  await assert.rejects(markSystemStarted("u3", "my", 0));
});

test("closing before the column script: no throw, row is started, never completed", async () => {
  assert.equal(await markSystemClosed("c1", "console"), false);
  const rows = await getOnboarding("c1");
  assert.equal(rows?.length, 1);
  assert.equal(rows?.[0].completedAt, null);
  const many = await getOnboardingForUsers(["c1"]);
  assert.equal(many?.get("c1")?.[0].closedAt, undefined, "no closed info without columns");
});

test("column script is idempotent; closing records closed_at/close_count, never completes", async () => {
  const script = readFileSync(new URL("../scripts/add-onboarding-closed-columns.cjs", import.meta.url), "utf8");
  const ddl = [...script.matchAll(/"(ALTER TABLE [^"]+)"/g)].map((m) => m[1]);
  assert.equal(ddl.length, 2);
  for (const stmt of ddl) await db.run(sql.raw(stmt));
  // Insert via Drizzle virker stadig med de ekstra kolonner.
  await markSystemStarted("c2", "simulishop");
  assert.equal(await markSystemClosed("c2", "simulishop"), true);
  assert.equal(await markSystemClosed("c2", "simulishop"), true);
  let many = await getOnboardingForUsers(["c2", "c2", "c3", ""]);
  assert.deepEqual([...many!.keys()].sort(), ["c2", "c3"]);
  const row = many!.get("c2")![0];
  assert.equal(row.completedAt, null);
  assert.equal(row.closeCount, 2);
  assert.ok(row.closedAt instanceof Date);
  assert.deepEqual(many!.get("c3"), []);

  await markSystemCompleted("c2", "simulishop");
  assert.equal(await markSystemClosed("c2", "simulishop"), true);
  many = await getOnboardingForUsers(["c2"]);
  const done = many!.get("c2")![0];
  assert.ok(done.completedAt instanceof Date, "closing after completion keeps completion");
  assert.equal(done.closeCount, 2, "closing a completed tour is not counted");
});

test("getOnboardingForUsers handles empty input and many ids", async () => {
  assert.equal((await getOnboardingForUsers([]))?.size, 0);
  const ids = Array.from({ length: 450 }, (_, i) => `x${i}`).concat(["u1"]);
  const many = await getOnboardingForUsers(ids);
  assert.equal(many?.size, 451);
  assert.equal(many?.get("u1")?.[0].system, "my");
});

test("en ældre version kan ikke gøre en nyere, kun startet version gennemført", async () => {
  await db.run(sql.raw("INSERT INTO `user` (`id`) VALUES ('v1')"));
  await markSystemStarted("v1", "expense", 2);
  await markSystemCompleted("v1", "expense", 1);
  let [row] = (await getOnboarding("v1"))!;
  assert.deepEqual([row.version, row.completedAt], [2, null]);
  await markSystemCompleted("v1", "expense", 2);
  [row] = (await getOnboarding("v1"))!;
  assert.ok(row.completedAt instanceof Date);
  const before = row.completedAt.getTime();
  // Den gamle fane bagefter ændrer intet, og version 1 løftes stadig til 2 ved en ny gennemførelse.
  await markSystemCompleted("v1", "expense", 1);
  [row] = (await getOnboarding("v1"))!;
  assert.deepEqual([row.version, row.completedAt?.getTime()], [2, before]);
  await markSystemCompleted("v1", "task", 1);
  await markSystemCompleted("v1", "task", 2);
  assert.equal((await getOnboarding("v1"))!.find((r) => r.system === "task")?.version, 2);
});
