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
await db.run(sql`insert into organization (id, name, slug, created_at) values ('org2', 'Skole 2', 'skole-2', ${Date.now()})`);
await db.run(sql`insert into organization (id, name, slug, created_at) values ('org3', 'Skole 3', 'skole-3', ${Date.now()})`);
await makeUser("sa", { memberRole: "superadmin" });
await makeUser("adm", { userRole: "admin", memberRole: "workspace_admin" });
await makeUser("teacher", { memberRole: "workspace_admin" });
await makeUser("elev", { memberRole: "student" });
await makeUser("vejl", { memberRole: "workspace_admin" });
await makeUser("ea", { memberRole: "student_manager" });
// vejl er elev i org2 og vejleder i org3.
await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values ('m-vejl-2', 'org2', 'vejl', 'student', ${Date.now()})`);
await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values ('m-vejl-3', 'org3', 'vejl', 'workspace_admin', ${Date.now()})`);
async function setActiveOrg(cookie: string, org: string | null) {
  const s = await auth.api.getSession({ headers: new Headers({ cookie }), query: { disableCookieCache: true } });
  assert.ok(s);
  await db.run(sql`update session set active_organization_id = ${org} where id = ${s.session.id}`);
}

const ORIGIN = "https://my.simulant.shop";
let ipN = 0;
async function signIn(id: string): Promise<string> {
  const res = await auth.handler(new Request("https://login.simulant.shop/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": `10.1.0.${++ipN}` },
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

test("endpointet afviser uden session (401) og for elever og vejledere uden aktiv skole (403)", async () => {
  vs.resetViewAsCaches();
  assert.equal((await call("GET", null)).status, 401);
  assert.equal((await call("POST", null, { role: "student" })).status, 401);
  for (const id of ["teacher", "elev"]) {
    const c = await signIn(id);
    await setActiveOrg(c, id === "elev" ? "org1" : null);
    assert.equal((await call("GET", c)).status, 403);
    assert.equal((await call("POST", c, { role: "student" })).status, 403);
  }
  const rows = await db.all(sql`select * from view_as`);
  assert.equal(rows.length, 0);
});

test("superadmin skifter, det logges, og apps ser rollen med det samme", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("sa");
  assert.deepEqual(await (await call("GET", c)).json(), {
    canViewAs: true, viewAsRole: null, selfRole: "superadmin", options: ["workspace_admin", "student_manager", "student"],
  });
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
    role: "student", realRole: "superadmin", viewAsRole: "student", canViewAs: true, selfRole: "superadmin",
  });
  assert.equal(await vs.getEffectiveRole(s, "superadmin", headers), "student");
  assert.equal(await vs.isViewingAs(s, headers), "student");
  // Uden hint-cookie slås det ikke op (egen rolle), men endpointet kender stadig visningen.
  assert.equal(await vs.getEffectiveRole(s, "superadmin", new Headers({ cookie: c })), "superadmin");
  assert.equal(await vs.getEffectiveRole(s, "superadmin"), "student");
  assert.deepEqual((await (await call("GET", c)).json()).viewAsRole, "student");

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

test("en gemt visning ignoreres, hvis den ikke gælder (vejleder med en anden aktiv skole)", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("teacher");
  await setActiveOrg(c, "org2"); // teacher er ikke medlem af org2
  const s = await sessionOf(c);
  await vs.writeViewAs({ sessionId: s.session.id, userId: "teacher", role: "student", organizationId: "org1" });
  assert.deepEqual(await vs.getViewAs({ session: s, realRole: "workspace_admin" }), {
    role: "workspace_admin", realRole: "workspace_admin", viewAsRole: null, canViewAs: false, selfRole: null,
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
    role: "student", isSuperadmin: false, viewAsRole: "student", canViewAs: true, selfRole: "superadmin",
  });
  // Uden visning: egen rolle og flaget urørt.
  await vs.writeViewAs({ sessionId: s.session.id, userId: "sa", role: null });
  assert.deepEqual(await vs.getAppViewAs({ session: s, memberRole: null, isSuperadmin: true, headers }), {
    role: "superadmin", isSuperadmin: true, viewAsRole: null, canViewAs: true, selfRole: "superadmin",
  });
  // Vejleder med en aktiv skole, hvor hun ikke er vejleder: ingen vælger, også med en (forfalsket) gemt visning og hint-cookie.
  const t = await mk("teacher");
  await db.run(sql`update session set active_organization_id = 'org2' where id = ${t.session.id}`);
  await vs.writeViewAs({ sessionId: t.session.id, userId: "teacher", role: "student" });
  assert.deepEqual(
    await vs.getAppViewAs({ session: t, memberRole: "workspace_admin", isSuperadmin: false, headers }),
    { role: "workspace_admin", isSuperadmin: false, viewAsRole: null, canViewAs: false, selfRole: null },
  );
});

test("vejleder: ser som Elevansvarlig/Elev i egen skole, aldrig opad, kun i skolen hvor den blev valgt", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("vejl");
  await setActiveOrg(c, "org1");
  assert.deepEqual(await (await call("GET", c)).json(), {
    canViewAs: true, viewAsRole: null, selfRole: "workspace_admin", options: ["student_manager", "student"],
  });
  // Opad/egen rolle: 403. Ugyldig: 400.
  assert.equal((await call("POST", c, { role: "workspace_admin" })).status, 403);
  assert.equal((await call("POST", c, { role: "superadmin" })).status, 200, "superadmin = tilbage til egen rolle");
  assert.equal((await call("POST", c, { role: "nope" })).status, 400);
  const res = await call("POST", c, { role: "student" });
  assert.equal(res.status, 200);
  assert.ok(res.headers.getSetCookie().some((h) => h.startsWith("__Secure-better-auth.view_as=student")));
  const cookie = `${c}; __Secure-better-auth.view_as=student`;
  const s = await sessionOf(cookie);
  const headers = new Headers({ cookie });
  assert.deepEqual(await vs.getViewAs({ session: s, realRole: "workspace_admin", headers }), {
    role: "student", realRole: "workspace_admin", viewAsRole: "student", canViewAs: true, selfRole: "workspace_admin",
  });
  // Appen giver en lavere rolle end visningen: lavest vinder.
  assert.equal(await vs.getEffectiveRole(s, "student", headers), "student");
  // getAppViewAs uden appens rolle (kun banner) og med.
  assert.deepEqual(await vs.getAppViewAs({ session: s, memberRole: "workspace_admin", isSuperadmin: false, headers }), {
    role: "student", isSuperadmin: false, viewAsRole: "student", canViewAs: true, selfRole: "workspace_admin",
  });
  assert.equal((await vs.getAppViewAs({ session: s, memberRole: null, isSuperadmin: false, headers })).viewAsRole, "student");
  assert.equal(await vs.isViewingAs(s, headers), "student");
  // Aktivitet mærkes og tæller ikke som elevfremgang.
  await recordActivity({ app: "nordbank", action: "transfer.sent", userId: "vejl", organizationId: "org1", role: "student" });
  const [ev] = await db.all<{ metadata: string }>(sql`select metadata from activity_event where user_id = 'vejl'`);
  assert.equal(JSON.parse(ev.metadata).viewAsRole, "student");
  assert.equal((await getActionCounts("org1", "vejl")).length, 0);

  // Skifter til en skole, hvor vejl kun er elev: ingen vælger, ingen visning (og intet opad).
  await setActiveOrg(c, "org2");
  const s2 = await sessionOf(cookie);
  assert.deepEqual(await vs.getViewAs({ session: s2, realRole: "student", headers }), {
    role: "student", realRole: "student", viewAsRole: null, canViewAs: false, selfRole: null,
  });
  assert.equal((await call("GET", c)).status, 403);
  assert.equal((await call("POST", c, { role: "student_manager" })).status, 403);
  // Aktivitet i org2 mærkes ikke længere (visningen gælder ikke).
  assert.equal(await vs.viewAsRoleForUser("vejl"), null);

  // Anden skole, hvor vejl også er vejleder: vælger ja, men visningen fra org1 gælder ikke her.
  await setActiveOrg(c, "org3");
  const s3 = await sessionOf(cookie);
  assert.deepEqual(await vs.getViewAs({ session: s3, realRole: "workspace_admin", headers }), {
    role: "workspace_admin", realRole: "workspace_admin", viewAsRole: null, canViewAs: true, selfRole: "workspace_admin",
  });
  assert.equal((await (await call("GET", c)).json()).viewAsRole, null);

  // Tilbage i org1 gælder visningen igen; "tilbage til egen rolle" rydder den og logges.
  await setActiveOrg(c, "org1");
  assert.equal((await call("POST", c, { role: null })).status, 200);
  const s4 = await sessionOf(cookie);
  assert.equal(await vs.getEffectiveRole(s4, "workspace_admin", headers), "workspace_admin");
  const audit = await db.all<{ organization_id: string; metadata: string }>(
    sql`select organization_id, metadata from auth_event where action = 'auth.view_as.changed' and user_id = 'vejl' order by id`);
  assert.deepEqual(audit.map((a) => [a.organization_id, JSON.parse(a.metadata).to]), [
    ["org1", "self"], ["org1", "student"], ["org1", "self"],
  ]);
});

test("elevansvarlig: kan kun se som Elev", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("ea");
  await setActiveOrg(c, "org1");
  assert.deepEqual(await (await call("GET", c)).json(), {
    canViewAs: true, viewAsRole: null, selfRole: "student_manager", options: ["student"],
  });
  assert.equal((await call("POST", c, { role: "student_manager" })).status, 403);
  assert.equal((await call("POST", c, { role: "workspace_admin" })).status, 403);
  assert.equal((await call("POST", c, { role: "student" })).status, 200);
  const cookie = `${c}; __Secure-better-auth.view_as=student`;
  const s = await sessionOf(cookie);
  assert.equal(await vs.getEffectiveRole(s, "student_manager", new Headers({ cookie })), "student");
});

test("en elev kan aldrig vælge, heller ikke med en forfalsket række", async () => {
  vs.resetViewAsCaches();
  const c = await signIn("elev");
  await setActiveOrg(c, "org1");
  const s = await sessionOf(c);
  await vs.writeViewAs({ sessionId: s.session.id, userId: "elev", role: "student_manager", organizationId: "org1" });
  const headers = new Headers({ cookie: `${c}; __Secure-better-auth.view_as=student_manager` });
  assert.deepEqual(await vs.getViewAs({ session: s, realRole: "student", headers }), {
    role: "student", realRole: "student", viewAsRole: null, canViewAs: false, selfRole: null,
  });
  assert.equal((await vs.getAppViewAs({ session: s, memberRole: null, isSuperadmin: false, headers })).viewAsRole, null);
  assert.equal(await vs.viewAsRoleForUser("elev"), null);
});

test("log ud sletter visningen (cascade)", async () => {
  const before = (await db.all(sql`select * from view_as`)).length;
  assert.ok(before > 0);
  await db.run(sql`delete from session`);
  assert.equal((await db.all(sql`select * from view_as`)).length, 0);
});

test("vejleder: nedgraderet vejleder med varm cache, forældet skole i sessionskopi, forældet admin-rolle", async () => {
  vs.resetViewAsCaches();
  await db.run(sql`insert into organization (id, name, slug, created_at) values ('org4', 'Skole 4', 'skole-4', ${Date.now()})`);
  await makeUser("ned", {});
  await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values ('m-ned-4', 'org4', 'ned', 'workspace_admin', ${Date.now()})`);
  await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values ('m-ned-1', 'org1', 'ned', 'workspace_admin', ${Date.now()})`);
  const row = await ctx.internalAdapter.createSession("ned");
  await db.run(sql`update session set active_organization_id = 'org4' where id = ${row.id}`);
  const s = { session: { id: row.id, activeOrganizationId: "org4" }, user: { id: "ned", role: "user" } };
  const headers = new Headers({ cookie: "__Secure-better-auth.view_as=student_manager" });
  await vs.writeViewAs({ sessionId: row.id, userId: "ned", role: "student_manager", organizationId: "org4" });
  // Varm cache: visningen gælder.
  assert.equal(await vs.isViewingAs(s, headers), "student_manager");
  // Nedgraderet til elev i org4 (cachen er stadig varm): visningen gælder ikke længere med det samme.
  await db.run(sql`update member set role = 'student' where id = 'm-ned-4'`);
  assert.equal(await vs.isViewingAs(s, headers), null);
  assert.equal(await vs.getEffectiveRole(s, "student", headers), "student");
  assert.equal((await vs.getAppViewAs({ session: s, memberRole: null, isSuperadmin: false, headers })).viewAsRole, null);
  // Forældet sessionskopi: appen tror org4, databasen siger org1 (hvor ned er vejleder): visningen fra org4 gælder ikke.
  await db.run(sql`update member set role = 'workspace_admin' where id = 'm-ned-4'`);
  await db.run(sql`update session set active_organization_id = 'org1' where id = ${row.id}`);
  assert.equal(await vs.isViewingAs(s, headers), null);
  // Forældet user.role = 'admin' i sessionskopien giver ikke superadmin.
  vs.resetViewAsCaches();
  assert.equal(await vs.isSuperadminForViewAs("ned", { userRole: "admin" }), false);
  assert.equal(await vs.isSuperadminForViewAs("ned", { userRole: "admin", fresh: true }), false);
});

test("vejleder med kommasepareret rolle (member,workspace_admin) kan se som elev", async () => {
  vs.resetViewAsCaches();
  await makeUser("komma", {});
  await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values ('m-komma', 'org1', 'komma', 'member,workspace_admin', ${Date.now()})`);
  await makeUser("kommasa", {});
  await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values ('m-kommasa', 'org2', 'kommasa', 'member,superadmin', ${Date.now()})`);
  const row = await ctx.internalAdapter.createSession("komma");
  await db.run(sql`update session set active_organization_id = 'org1' where id = ${row.id}`);
  const s = { session: { id: row.id, activeOrganizationId: "org1" }, user: { id: "komma", role: "user" } };
  assert.equal(await vs.staffRoleInOrg("komma", "org1"), "workspace_admin");
  assert.equal(await vs.staffRoleInOrg("komma", "org1", { fresh: true }), "workspace_admin");
  await vs.writeViewAs({ sessionId: row.id, userId: "komma", role: "student", organizationId: "org1" });
  const headers = new Headers({ cookie: "__Secure-better-auth.view_as=student" });
  const va = await vs.getViewAs({ session: s, realRole: "member,workspace_admin", headers });
  assert.equal(va.canViewAs, true);
  assert.equal(va.selfRole, "workspace_admin");
  assert.equal(va.viewAsRole, "student");
  assert.equal(va.role, "student");
  assert.equal(await vs.viewAsRoleForUser("komma"), "student");
  // member,superadmin tæller som superadmin.
  assert.equal(await vs.isSuperadminForViewAs("kommasa"), true);
  assert.equal(await vs.isSuperadminForViewAs("kommasa", { fresh: true }), true);
});

test("demo i én session påvirker ikke aktivitet og guides i en anden, når appen giver sessionId", async () => {
  vs.resetViewAsCaches();
  await makeUser("demo", { memberRole: "workspace_admin" });
  const mk = async () => {
    const row = await ctx.internalAdapter.createSession("demo");
    await db.run(sql`update session set active_organization_id = 'org1' where id = ${row.id}`);
    return row.id;
  };
  const klassen = await mk();
  const egen = await mk();
  await vs.writeViewAs({ sessionId: klassen, userId: "demo", role: "student", organizationId: "org1" });

  assert.equal(await vs.viewAsRoleForUser("demo", klassen), "student");
  assert.equal(await vs.viewAsRoleForUser("demo", egen), null);
  assert.equal(await vs.viewAsRoleForUser("demo"), "student", "uden sessionId som hidtil");

  const act = { app: "nordbank", action: "transfer.sent", userId: "demo", organizationId: "org1" };
  await recordActivity({ ...act, sessionId: klassen });
  await recordPresence({ app: "nordbank", userId: "demo", organizationId: "org1", sessionId: klassen });
  assert.deepEqual(await getAppStats("org1", "demo"), []);
  await recordActivity({ ...act, sessionId: egen });
  await recordPresence({ app: "nordbank", userId: "demo", organizationId: "org1", sessionId: egen });
  const [stats] = await getAppStats("org1", "demo");
  assert.deepEqual([stats.actions, stats.minutes, stats.activeDays], [1, 1, 1]);

  await markSystemCompleted("demo", "nordbank", 1, { sessionId: egen });
  assert.deepEqual((await getOnboarding("demo", { sessionId: egen }))?.map((r) => r.system), ["nordbank"]);
  assert.deepEqual(await getOnboarding("demo", { sessionId: klassen }), []);

  // En anden brugers session giver aldrig en visning, og en elev får den heller ikke med sessionId.
  assert.equal(await vs.viewAsRoleForUser("sa", klassen), null);
  assert.equal(await vs.viewAsRoleForUser("elev", klassen), null);
});
