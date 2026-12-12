import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Lokal SQLite-fil med alle migrationer (inkl. 0005_view_as) i stedet for auth-databasen.
const dir = mkdtempSync(join(tmpdir(), "view-as-"));
process.env.SIMULANT_AUTH_DB_URL = `file:${join(dir, "auth.db")}`;
process.env.SIMULANT_AUTH_DB_TOKEN = "test";
process.env.BETTER_AUTH_SECRET = "test-secret-view-as-0123456789abcdefghij";
process.env.BETTER_AUTH_URL = "https://login.simulant.shop";

const { db } = await import("./db");
const { migrate } = await import("drizzle-orm/libsql/migrator");
await migrate(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
const { sql } = await import("drizzle-orm");
const { auth } = await import("./auth");
const vs = await import("./view-as-server");
const { recordActivity, recordPresence, getAppStats, getActionCounts } = await import("./activity");
const { getOnboarding, getOnboardingForUsers, markSystemCompleted } = await import("./onboarding-server");

const ctx = await auth.$context;
const PW = "kodeord-til-test-123";
async function makeUser(id: string, opts: { userRole?: string; memberRole?: string } = {}) {
  await db.run(sql`insert into user (id, name, email, email_verified, created_at, updated_at, role)
    values (${id}, ${id}, ${`${id}@test.dk`}, 1, ${Date.now()}, ${Date.now()}, ${opts.userRole ?? "user"})`);
  await ctx.internalAdapter.linkAccount({ userId: id, providerId: "credential", accountId: id, password: await ctx.password.hash(PW) });
  if (opts.memberRole) {
    await db.run(sql`insert into member (id, organization_id, user_id, role, created_at)
      values (${`m-${id}`}, 'org1', ${id}, ${opts.memberRole}, ${Date.now()})`);
  }
}
await db.run(sql`insert into organization (id, name, slug, created_at) values ('org1', 'Skole', 'skole', ${Date.now()})`);
await makeUser("sa", { memberRole: "superadmin" });
await makeUser("adm", { userRole: "admin", memberRole: "workspace_admin" });
await makeUser("teacher", { memberRole: "workspace_admin" });
await makeUser("elev", { memberRole: "student" });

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
function call(method: "GET" | "POST", cookie: string | null, body?: unknown) {
  const headers: Record<string, string> = { origin: ORIGIN };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  return auth.handler(new Request("https://login.simulant.shop/api/auth/view-as", {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }));
}
async function sessionOf(cookie: string) {
  const s = await auth.api.getSession({ headers: new Headers({ cookie }), query: { disableCookieCache: true } });
  assert.ok(s);
  return s;
}

test("endpointet afviser uden session (401) og for ikke-superadmins (403)", async () => {
  assert.equal((await call("GET", null)).status, 401);
  assert.equal((await call("POST", null, { role: "student" })).status, 401);
  for (const id of ["teacher", "elev"]) {
    const c = await signIn(id);
    assert.equal((await call("GET", c)).status, 403);
    assert.equal((await call("POST", c, { role: "student" })).status, 403);
  }
  const rows = await db.all(sql`select * from view_as`);
  assert.equal(rows.length, 0);
});

test("superadmin skifter, det logges, og apps ser rollen med det samme", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("sa");
  assert.deepEqual(await (await call("GET", c)).json(), { canViewAs: true, viewAsRole: null });
  assert.equal((await call("POST", c, { role: "nope" })).status, 400);
  const res = await call("POST", c, { role: "student" });
  assert.equal(res.status, 200);
  const hint = res.headers.getSetCookie().find((h) => h.startsWith("__Secure-better-auth.view_as=student"));
  assert.ok(hint, "hint-cookie sættes");
  assert.match(hint!, /Domain=\.simulant\.shop/i);
  const cookie = `${c}; __Secure-better-auth.view_as=student`;
  const s = await sessionOf(cookie);
  const headers = new Headers({ cookie });
  assert.deepEqual(await vs.getViewAs({ session: s, realRole: "superadmin", headers }), {
    role: "student", realRole: "superadmin", viewAsRole: "student", canViewAs: true,
  });
  assert.equal(await vs.getEffectiveRole(s, "superadmin", headers), "student");
  assert.equal(await vs.isViewingAs(s, headers), "student");
  // Uden hint-cookie slås det ikke op (egen rolle), men endpointet kender stadig visningen.
  assert.equal(await vs.getEffectiveRole(s, "superadmin", new Headers({ cookie: c })), "superadmin");
  assert.equal(await vs.getEffectiveRole(s, "superadmin"), "student");
  assert.deepEqual(await (await call("GET", c)).json(), { canViewAs: true, viewAsRole: "student" });

  // Aktivitet: rigtig bruger, mærket, tæller ikke i fremgang; presence tæller ikke.
  await recordActivity({ app: "nordbank", action: "transfer.sent", userId: "sa", organizationId: "org1", role: "student" });
  await recordPresence({ app: "nordbank", userId: "sa", organizationId: "org1" });
  const [ev] = await db.all<{ user_id: string; metadata: string }>(sql`select user_id, metadata from activity_event where user_id = 'sa'`);
  assert.equal(ev.user_id, "sa");
  assert.equal(JSON.parse(ev.metadata).viewAsRole, "student");
  assert.equal((await db.all(sql`select * from activity_presence where user_id = 'sa'`)).length, 0);
  assert.equal((await getAppStats("org1", "sa")).length, 0);
  assert.equal((await getActionCounts("org1", "sa")).length, 0);

  // Guides: egen nøgle pr. visning; superadminens egne guides røres ikke.
  await markSystemCompleted("sa", "nordbank");
  assert.deepEqual((await getOnboarding("sa"))?.map((r) => r.system), ["nordbank"]);

  // Tilbage til egen rolle.
  const back = await call("POST", c, { role: null });
  assert.equal(back.status, 200);
  assert.ok(back.headers.getSetCookie().some((h) => /^__Secure-better-auth\.view_as=;/.test(h) && /Max-Age=0/i.test(h)));
  assert.equal(await vs.getEffectiveRole(s, "superadmin", headers), "superadmin");
  assert.deepEqual(await getOnboarding("sa"), []);
  assert.deepEqual((await getOnboardingForUsers(["sa"]))?.get("sa"), []);
  await recordActivity({ app: "nordbank", action: "transfer.sent", userId: "sa", organizationId: "org1", role: "superadmin" });
  assert.equal((await getActionCounts("org1", "sa"))[0]?.count, 1);

  const audit = await db.all<{ action: string; user_id: string; organization_id: string; metadata: string }>(
    sql`select action, user_id, organization_id, metadata from auth_event where action = 'auth.view_as.changed' order by id`);
  assert.deepEqual(audit.map((a) => [a.user_id, a.organization_id, JSON.parse(a.metadata).from, JSON.parse(a.metadata).to]), [
    ["sa", "org1", "self", "student"],
    ["sa", "org1", "student", "self"],
  ]);
});

test("user.role admin må også; visningen hæver aldrig rollen", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("adm");
  assert.equal((await call("POST", c, { role: "student_manager" })).status, 200);
  const s = await sessionOf(c);
  assert.equal(await vs.getEffectiveRole(s, "workspace_admin"), "student_manager");
  assert.equal(await vs.getEffectiveRole(s, "student"), "student");
  assert.equal(await vs.getEffectiveRole(s, null), null);
});

test("en gemt visning ignoreres, hvis brugeren ikke længere er superadmin", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("teacher");
  const s = await sessionOf(c);
  await vs.writeViewAs({ sessionId: s.session.id, userId: "teacher", role: "student" });
  assert.deepEqual(await vs.getViewAs({ session: s, realRole: "workspace_admin" }), {
    role: "workspace_admin", realRole: "workspace_admin", viewAsRole: null, canViewAs: false,
  });
  await recordActivity({ app: "my", action: "page.viewed", userId: "teacher", organizationId: "org1" });
  const [ev] = await db.all<{ metadata: string | null }>(sql`select metadata from activity_event where user_id = 'teacher'`);
  assert.equal(ev.metadata, null);
});

test("getAppViewAs: superadmin-flag giver præcis visningens rolle, flaget slås fra; andre får intet", async () => {
  vs.resetViewAsCaches();
  // Sessioner direkte (ikke via login, som er rate-limited i testen).
  const mk = async (id: string) => {
    const row = await ctx.internalAdapter.createSession(id);
    return { session: { id: row.id }, user: { id, role: id === "adm" ? "admin" : "user" } };
  };
  const s = await mk("sa");
  await vs.writeViewAs({ sessionId: s.session.id, userId: "sa", role: "student" });
  const headers = new Headers({ cookie: "__Secure-better-auth.view_as=student" });
  // Platform-superadmin uden medlemskab i skolen: ser skolen som Elev.
  assert.deepEqual(await vs.getAppViewAs({ session: s, memberRole: null, isSuperadmin: true, headers }), {
    role: "student", isSuperadmin: false, viewAsRole: "student", canViewAs: true,
  });
  // Uden visning: egen rolle og flaget urørt.
  await vs.writeViewAs({ sessionId: s.session.id, userId: "sa", role: null });
  assert.deepEqual(await vs.getAppViewAs({ session: s, memberRole: null, isSuperadmin: true, headers }), {
    role: "superadmin", isSuperadmin: true, viewAsRole: null, canViewAs: true,
  });
  // Almindelig lærer: aldrig vælger, også med en (forfalsket) gemt visning og hint-cookie.
  const t = await mk("teacher");
  await vs.writeViewAs({ sessionId: t.session.id, userId: "teacher", role: "student" });
  assert.deepEqual(
    await vs.getAppViewAs({ session: t, memberRole: "workspace_admin", isSuperadmin: false, headers }),
    { role: "workspace_admin", isSuperadmin: false, viewAsRole: null, canViewAs: false },
  );
});

test("log ud sletter visningen (cascade)", async () => {
  const before = (await db.all(sql`select * from view_as`)).length;
  assert.ok(before > 0);
  await db.run(sql`delete from session`);
  assert.equal((await db.all(sql`select * from view_as`)).length, 0);
});
