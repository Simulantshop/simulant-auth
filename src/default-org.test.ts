import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Standardskolen ved login og i resolveActiveOrg: ældste medlemskab i en skole, der ikke er arkiveret.
const dir = mkdtempSync(join(tmpdir(), "default-org-"));
process.env.SIMULANT_AUTH_DB_URL = `file:${join(dir, "auth.db")}`;
process.env.SIMULANT_AUTH_DB_TOKEN = "test";
process.env.BETTER_AUTH_SECRET = "test-secret-default-org-0123456789abcdef";
process.env.BETTER_AUTH_URL = "https://login.simulant.shop";
registerHooks({
  resolve: (spec, context, next) =>
    spec === "server-only" ? { url: "data:text/javascript,export{}", shortCircuit: true } : next(spec, context),
});

const { db } = await import("./db");
const { migrate } = await import("drizzle-orm/libsql/migrator");
await migrate(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
const { sql } = await import("drizzle-orm");
const { auth } = await import("./auth");
const { resolveActiveOrg, resolveWorkspace } = await import("./server");
const ctx = await auth.$context;

for (const [id, meta] of [["gl", '{"archived":true}'], ["ny", '{"entitlements":["task"]}'], ["ny2", null]] as const) {
  await db.run(sql`insert into organization (id, name, slug, metadata, created_at) values (${id}, ${id}, ${id}, ${meta}, 1)`);
}
const PW = "kodeord-til-test-123";
async function makeUser(id: string, orgs: string[]) {
  await db.run(sql`insert into user (id, name, email, email_verified, created_at, updated_at, role)
    values (${id}, ${id}, ${`${id}@test.dk`}, 1, 1, 1, 'user')`);
  await ctx.internalAdapter.linkAccount({ userId: id, providerId: "credential", accountId: id, password: await ctx.password.hash(PW) });
  for (const [i, org] of orgs.entries()) {
    await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values (${`${id}-${org}`}, ${org}, ${id}, 'student', ${1000 + i})`);
  }
}
await makeUser("elev", ["gl", "ny", "ny2"]);
await makeUser("kungl", ["gl"]);

let ip = 0;
async function signIn(id: string) {
  const res = await auth.handler(new Request("https://login.simulant.shop/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://my.simulant.shop", "x-forwarded-for": `10.9.0.${++ip}` },
    body: JSON.stringify({ email: `${id}@test.dk`, password: PW }),
  }));
  assert.equal(res.status, 200);
  return new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
}

test("login vælger ikke en arkiveret skole, når eleven også har en aktiv", async () => {
  const headers = await signIn("elev");
  const [row] = await db.all<{ org: string }>(sql`select active_organization_id as org from session where user_id = 'elev'`);
  assert.equal(row.org, "ny");
  assert.equal((await resolveWorkspace({ headers })).org?.id, "ny");
});

test("session uden aktiv skole: samme regel i resolveActiveOrg og i auth-hooken", async () => {
  assert.equal((await resolveActiveOrg("elev", null))?.id, "ny");
  const headers = await signIn("elev");
  await db.run(sql`update session set active_organization_id = null where user_id = 'elev'`);
  await auth.handler(new Request("https://login.simulant.shop/api/auth/get-session?disableCookieCache=true", { headers }));
  const rows = await db.all<{ org: string | null }>(sql`select active_organization_id as org from session where user_id = 'elev' and active_organization_id is not null`);
  assert.deepEqual(rows.map((r) => r.org), ["ny"]);
});

test("kun arkiverede skoler giver stadig ingen adgang, og en arkiveret skole kan ikke vælges direkte", async () => {
  const headers = await signIn("kungl");
  const [row] = await db.all<{ org: string | null }>(sql`select active_organization_id as org from session where user_id = 'kungl'`);
  assert.equal(row.org, null);
  assert.equal((await resolveWorkspace({ headers })).org, null);
  assert.equal(await resolveActiveOrg("elev", "gl"), null);
});
