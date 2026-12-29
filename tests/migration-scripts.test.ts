import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeEach, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// De gamle flytte-scripts mod en lokal fil. Scripts køres fra en kopi, så stack-export.json aldrig
// skrives i repoet, og en .env dér aldrig læses.
const root = join(import.meta.dir, "..");
const dir = mkdtempSync(join(tmpdir(), "migration-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let work: string;
let url: string;
let db: Client;
let n = 0;

beforeEach(async () => {
  work = join(dir, String(++n));
  mkdirSync(work);
  for (const d of ["scripts", "src"]) cpSync(join(root, d), join(work, d), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(work, "node_modules"));
  writeFileSync(join(work, "package.json"), '{"type":"module"}');
  url = `file:${join(work, "auth.db")}`;
  db = createClient({ url });
  for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) {
    for (const s of readFileSync(join(root, "drizzle", f), "utf8").split("--> statement-breakpoint")) if (s.trim()) await db.execute(s);
  }
});

const user = (id: string, email: string | null, signedUpAt = "2026-01-01") => ({ id, email, emailVerified: true, name: id, image: null, signedUpAt, isDisabled: false });
const team = (id: string) => ({ id, name: id, slug: id, image: null, createdAt: "2026-01-01", metadata: null });
const membership = (userId: string, organizationId: string, role = "student") => ({ userId, organizationId, role, createdAt: "2026-01-01" });
function writeExport(users: unknown[], teams: unknown[], memberships: unknown[]) {
  const json = JSON.stringify({ exportedAt: "x", counts: { users: users.length, teams: teams.length, memberships: memberships.length }, users, teams, memberships });
  writeFileSync(join(work, "stack-export.json"), json);
  return json;
}
async function run(script: string) {
  const p = Bun.spawn([process.execPath, script], {
    cwd: work, stdout: "pipe", stderr: "pipe",
    env: { PATH: process.env.PATH ?? "", HOME: "/tmp", SIMULANT_AUTH_DB_URL: url, SIMULANT_AUTH_DB_TOKEN: "test" },
  });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}
const count = async (t: string) => Number((await db.execute(`select count(*) as n from "${t}"`)).rows[0].n);
const IMPORT = "scripts/migration/import-to-better-auth.ts";

test("truncate-and-import er spærret og sletter intet", async () => {
  await db.execute("insert into user (id, name, email, email_verified, created_at, updated_at) values ('u', 'u', 'u@test.dk', 1, 1, 1)");
  const { code, err } = await run("scripts/migration/truncate-and-import.cjs");
  expect(code).toBe(1);
  expect(err).toContain("Spærret");
  expect(await count("user")).toBe(1);
});

test("dedupe stopper uden at ændre filen, når et medlemskab ville gå tabt", async () => {
  const before = writeExport([user("a", "v@test.dk", "2025-01-01"), user("b", "V@test.dk")], [team("A"), team("B")], [membership("a", "A"), membership("b", "B")]);
  expect((await run("scripts/migration/dedupe-export.cjs")).code).toBe(1);
  expect(readFileSync(join(work, "stack-export.json"), "utf8")).toBe(before);
  // Samme medlemskaber på begge konti: sammenlægges som før.
  writeExport([user("a", "v@test.dk", "2025-01-01"), user("b", "V@test.dk")], [team("A")], [membership("a", "A"), membership("b", "A")]);
  expect((await run("scripts/migration/dedupe-export.cjs")).code).toBe(0);
  expect(JSON.parse(readFileSync(join(work, "stack-export.json"), "utf8")).memberships).toEqual([membership("a", "A")]);
});

test("importen stopper før første skrivning ved et medlemskab uden bruger eller skole", async () => {
  writeExport([user("a", "a@test.dk"), user("b", null)], [team("A")], [membership("a", "A"), membership("b", "A")]);
  expect((await run(IMPORT)).code).toBe(1);
  expect([await count("user"), await count("organization"), await count("member")]).toEqual([0, 0, 0]);
  writeExport([user("a", "a@test.dk")], [team("A")], [membership("a", "findes-ikke")]);
  expect((await run(IMPORT)).code).toBe(1);
  expect(await count("user")).toBe(0);
});

test("samme medlemskab to gange i eksporten giver én række, og kontrollen finder dubletter", async () => {
  writeExport([user("a", "a@test.dk")], [team("A")], [membership("a", "A"), membership("a", "A")]);
  expect((await run(IMPORT)).code).toBe(0);
  expect(await count("member")).toBe(1);
  expect((await run("scripts/verify-mirror.cjs")).code).toBe(0);
  await db.execute("insert into member (id, organization_id, user_id, role, created_at) values ('dublet', 'A', 'a', 'student', 1)");
  const check = await run("scripts/verify-mirror.cjs");
  expect(check.out).toContain("DUPLICATE MEMBERSHIPS IN DB: 1");
  expect(check.code).toBe(1);
});
