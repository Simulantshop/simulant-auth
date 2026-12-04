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
const { getOnboarding, markSystemCompleted, markSystemStarted } = await import("./onboarding-server");
const { sql } = await import("drizzle-orm");

const migration = readFileSync(new URL("../drizzle/0004_onboarding_progress.sql", import.meta.url), "utf8");
// Minimal user-tabel til fremmednøglen (libsql håndhæver foreign keys).
await db.run(sql.raw("CREATE TABLE `user` (`id` text PRIMARY KEY NOT NULL)"));
await db.run(sql.raw("INSERT INTO `user` (`id`) VALUES ('u1'), ('u2'), ('u3')"));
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
