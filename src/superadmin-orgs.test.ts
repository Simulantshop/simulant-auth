import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Lokal SQLite-fil med alle migrationer i stedet for auth-databasen.
const dir = mkdtempSync(join(tmpdir(), "superadmin-orgs-"));
process.env.SIMULANT_AUTH_DB_URL = `file:${join(dir, "auth.db")}`;
process.env.SIMULANT_AUTH_DB_TOKEN = "test";
process.env.BETTER_AUTH_SECRET = "test-secret-superadmin-orgs-0123456789abcdef";
process.env.BETTER_AUTH_URL = "https://login.simulant.shop";
process.env.SIMULANT_ADMIN_TEAM_ID = "admin";

const { db } = await import("./db");
const { migrate } = await import("drizzle-orm/libsql/migrator");
await migrate(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
const { sql } = await import("drizzle-orm");
const { auth } = await import("./auth");
// server.ts importerer "server-only" (findes i apps, ikke her): peg den på et tomt modul i testen.
const { registerHooks } = await import("node:module");
registerHooks({
  resolve: (spec, context, next) =>
    spec === "server-only" ? { url: "data:text/javascript,export{}", shortCircuit: true } : next(spec, context),
});
const server = await import("./server");

const ctx = await auth.$context;
const PW = "kodeord-til-test-123";
const now = Date.now();
for (const [id, name, meta] of [
  ["admin", "Simulant Admin", "{}"],
  ["s1", "Skole Et", JSON.stringify({ entitlements: ["task"] })],
  ["s2", "Skole To", "{}"],
  ["gl", "Gammel skole", JSON.stringify({ archived: true })],
] as const) {
  await db.run(sql`insert into organization (id, name, slug, metadata, created_at) values (${id}, ${name}, ${id}, ${meta}, ${now})`);
}
async function makeUser(id: string, members: [string, string][]) {
  await db.run(sql`insert into user (id, name, email, email_verified, created_at, updated_at, role)
    values (${id}, ${id}, ${`${id}@test.dk`}, 1, ${now}, ${now}, 'user')`);
  await ctx.internalAdapter.linkAccount({ userId: id, providerId: "credential", accountId: id, password: await ctx.password.hash(PW) });
  for (const [org, role] of members) {
    await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values (${`m-${id}-${org}`}, ${org}, ${id}, ${role}, ${now})`);
  }
}
await makeUser("sa", [["admin", "superadmin"], ["s1", "workspace_admin"]]);
await makeUser("laerer", [["s1", "workspace_admin"]]);

const ORIGIN = "https://my.simulant.shop";
async function signIn(id: string): Promise<string> {
  const res = await auth.handler(new Request("https://login.simulant.shop/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email: `${id}@test.dk`, password: PW }),
  }));
  assert.equal(res.status, 200, await res.clone().text());
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}
function call(path: string, cookie: string, body?: unknown) {
  const headers: Record<string, string> = { origin: ORIGIN, cookie };
  if (body !== undefined) headers["content-type"] = "application/json";
  return auth.handler(new Request(`https://login.simulant.shop/api/auth${path}`, {
    method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body),
  }));
}
async function activeOrg(cookie: string) {
  const s = await auth.api.getSession({ headers: new Headers({ cookie }), query: { disableCookieCache: true } });
  return s?.session.activeOrganizationId ?? null;
}

test("organization/list: superadmin får alle ikke-arkiverede skoler, læreren kun sine", async () => {
  const sa = await signIn("sa");
  const ids = ((await (await call("/organization/list", sa)).json()) as { id: string }[]).map((o) => o.id).sort();
  assert.deepEqual(ids, ["admin", "s1", "s2"]);
  const t = await signIn("laerer");
  const tIds = ((await (await call("/organization/list", t)).json()) as { id: string }[]).map((o) => o.id);
  assert.deepEqual(tIds, ["s1"]);
});

test("organization/set-active: superadmin kan vælge en skole uden medlemskab; læreren kan ikke", async () => {
  const sa = await signIn("sa");
  const res = await call("/organization/set-active", sa, { organizationId: "s2" });
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal(((await res.json()) as { id: string }).id, "s2");
  assert.equal(await activeOrg(sa), "s2");
  // Arkiveret skole: better-auth's normale svar (ikke medlem).
  assert.equal((await call("/organization/set-active", sa, { organizationId: "gl" })).status, 403);
  // Egen skole går den normale vej.
  assert.equal((await call("/organization/set-active", sa, { organizationId: "s1" })).status, 200);
  assert.equal(await activeOrg(sa), "s1");

  const t = await signIn("laerer");
  assert.equal((await call("/organization/set-active", t, { organizationId: "s2" })).status, 403);
  assert.notEqual(await activeOrg(t), "s2");
});

test("server: listSwitcherOrgs og resolveActiveOrg følger samme regel", async () => {
  const s = server;
  assert.deepEqual((await s.listSwitcherOrgs("sa")).map((o) => o.id), ["s1", "s2"]);
  assert.deepEqual((await s.listSwitcherOrgs("sa", { appSlug: "task" })).map((o) => o.id), ["s1"]);
  assert.deepEqual((await s.listSwitcherOrgs("laerer")).map((o) => o.id), ["s1"]);
  assert.equal((await s.resolveActiveOrg("sa", "s2"))?.id, "s2");
  assert.equal(await s.resolveActiveOrg("laerer", "s2"), null);
  assert.equal(await s.resolveActiveOrg("sa", "gl"), null);
});
