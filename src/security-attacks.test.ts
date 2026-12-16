import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Angreb mod den fælles auth-instans (sikkerhedsgennemgang 12/12-2026): rolle-eskalering,
// masse-tildeling, admin-endpoints, OTP-gæt, cookie-flag og session-fiksering.
// Lokal SQLite-fil med alle migrationer i stedet for auth-databasen.
const dir = mkdtempSync(join(tmpdir(), "security-attacks-"));
process.env.SIMULANT_AUTH_DB_URL = `file:${join(dir, "auth.db")}`;
process.env.SIMULANT_AUTH_DB_TOKEN = "test";
process.env.BETTER_AUTH_SECRET = "test-secret-security-attacks-0123456789abcdef";
process.env.BETTER_AUTH_URL = "https://login.simulant.shop";
process.env.SIMULANT_ADMIN_TEAM_ID = "admin";

const { db } = await import("./db");
const { migrate } = await import("drizzle-orm/libsql/migrator");
await migrate(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
const { sql } = await import("drizzle-orm");
const { auth } = await import("./auth");

const ctx = await auth.$context;
const PW = "kodeord-til-test-123";
const now = Date.now();
for (const [id, name] of [["admin", "Simulant Admin"], ["s1", "Skole Et"], ["s2", "Skole To"]] as const) {
  await db.run(sql`insert into organization (id, name, slug, metadata, created_at) values (${id}, ${name}, ${id}, '{}', ${now})`);
}
async function makeUser(id: string, members: [string, string][]) {
  await db.run(sql`insert into user (id, name, email, email_verified, created_at, updated_at, role)
    values (${id}, ${id}, ${`${id}@test.dk`}, 1, ${now}, ${now}, 'user')`);
  await ctx.internalAdapter.linkAccount({ userId: id, providerId: "credential", accountId: id, password: await ctx.password.hash(PW) });
  for (const [org, role] of members) {
    await db.run(sql`insert into member (id, organization_id, user_id, role, created_at) values (${`m-${id}-${org}`}, ${org}, ${id}, ${role}, ${now})`);
  }
}
await makeUser("laerer", [["s1", "workspace_admin"]]);
await makeUser("elev", [["s1", "student"]]);
await makeUser("elev2", [["s2", "student"]]);
await makeUser("sa", [["admin", "superadmin"]]);

const ORIGIN = "https://my.simulant.shop";
// Hvert kald får sin egen IP, så rate-limiteren ikke blander testene sammen.
let ipN = 0;
const nextIp = () => `10.0.${Math.floor(++ipN / 250)}.${ipN % 250}`;
async function signIn(id: string): Promise<{ cookie: string; setCookies: string[] }> {
  const res = await auth.handler(new Request("https://login.simulant.shop/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": nextIp() },
    body: JSON.stringify({ email: `${id}@test.dk`, password: PW }),
  }));
  assert.equal(res.status, 200, await res.clone().text());
  const setCookies = res.headers.getSetCookie();
  return { cookie: setCookies.map((c) => c.split(";")[0]).join("; "), setCookies };
}
function call(path: string, cookie: string, body?: unknown, ip = nextIp()) {
  const headers: Record<string, string> = { origin: ORIGIN, cookie, "x-forwarded-for": ip };
  if (body !== undefined) headers["content-type"] = "application/json";
  return auth.handler(new Request(`https://login.simulant.shop/api/auth${path}`, {
    method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body),
  }));
}
async function memberRole(userId: string, orgId: string) {
  const rows = await db.all<{ role: string }>(sql`select role from member where user_id = ${userId} and organization_id = ${orgId}`);
  return rows[0]?.role ?? null;
}

test("signup er slået fra (ingen selvoprettede konti eller roller)", async () => {
  const res = await call("/sign-up/email", "", { email: "ny@test.dk", password: PW, name: "Ny", role: "admin" });
  assert.notEqual(res.status, 200);
  const rows = await db.all(sql`select id from user where email = 'ny@test.dk'`);
  assert.equal(rows.length, 0);
});

test("update-user kan ikke sætte role/emailVerified/banned (masse-tildeling)", async () => {
  const { cookie } = await signIn("elev");
  const res = await call("/update-user", cookie, { name: "Elev", role: "admin", banned: false, emailVerified: true, email: "x@evil.dk" });
  const [u] = await db.all<{ role: string; email: string; name: string }>(sql`select role, email, name from user where id = 'elev'`);
  assert.equal(u.role, "user", `status ${res.status}`);
  assert.equal(u.email, "elev@test.dk");
});

test("lærer kan ikke gøre nogen til superadmin via organization-plugin (opdatér rolle / invitér / tilføj)", async () => {
  const { cookie } = await signIn("laerer");
  const upd = await call("/organization/update-member-role", cookie, { memberId: "m-elev-s1", role: "superadmin", organizationId: "s1" });
  assert.notEqual(upd.status, 200, await upd.clone().text());
  assert.equal(await memberRole("elev", "s1"), "student");
  const self = await call("/organization/update-member-role", cookie, { memberId: "m-laerer-s1", role: "superadmin", organizationId: "s1" });
  assert.notEqual(self.status, 200);
  assert.equal(await memberRole("laerer", "s1"), "workspace_admin");
  const inv = await call("/organization/invite-member", cookie, { email: "ondt@test.dk", role: "superadmin", organizationId: "s1" });
  assert.notEqual(inv.status, 200);
  const add = await call("/organization/add-member", cookie, { userId: "elev2", role: "superadmin", organizationId: "s1" });
  assert.notEqual(add.status, 200);
  assert.equal(await memberRole("elev2", "s1"), null);
  // Ingen kan oprette skoler selv.
  const create = await call("/organization/create", cookie, { name: "Min skole", slug: "min-skole" });
  assert.notEqual(create.status, 200);
});

test("elev kan ikke fjerne medlemmer eller læse en anden skoles medlemmer", async () => {
  const { cookie } = await signIn("elev");
  const rm = await call("/organization/remove-member", cookie, { memberIdOrEmail: "m-laerer-s1", organizationId: "s1" });
  assert.notEqual(rm.status, 200);
  assert.equal(await memberRole("laerer", "s1"), "workspace_admin");
  const full = await call("/organization/get-full-organization?organizationId=s2", cookie);
  assert.notEqual(full.status, 200);
  const list = await call("/organization/list-members?organizationId=s2", cookie);
  assert.notEqual(list.status, 200);
  const set = await call("/organization/set-active", cookie, { organizationId: "s2" });
  assert.equal(set.status, 403);
});

test("admin-plugin: almindelige brugere og lærere afvises (set-role, impersonate, create-user, list-users)", async () => {
  const { cookie } = await signIn("laerer");
  for (const [path, body] of [
    ["/admin/set-role", { userId: "laerer", role: "admin" }],
    ["/admin/impersonate-user", { userId: "elev" }],
    ["/admin/create-user", { email: "a@test.dk", password: PW, name: "A", role: "admin" }],
    ["/admin/unban-user", { userId: "elev" }],
    ["/admin/set-user-password", { userId: "elev", newPassword: "nytkodeord123456" }],
  ] as const) {
    const res = await call(path, cookie, body);
    assert.ok(res.status === 401 || res.status === 403, `${path} gav ${res.status}`);
  }
  const lu = await call("/admin/list-users", cookie);
  assert.ok(lu.status === 401 || lu.status === 403);
  const [u] = await db.all<{ role: string }>(sql`select role from user where id = 'laerer'`);
  assert.equal(u.role, "user");
});

test("view-as: elever får 403; vejleder kun nedad i egen aktiv skole", async () => {
  const elev = await signIn("elev");
  assert.equal((await call("/view-as", elev.cookie, { role: "student" })).status, 403);
  const { cookie } = await signIn("laerer");
  // Uden aktiv skole: 403.
  await db.run(sql`update session set active_organization_id = null where user_id = 'laerer'`);
  assert.equal((await call("/view-as", cookie, { role: "student" })).status, 403);
  // Aktiv skole s2 (ikke medlem, forfalsket): 403.
  await db.run(sql`update session set active_organization_id = 's2' where user_id = 'laerer'`);
  assert.equal((await call("/view-as", cookie, { role: "student" })).status, 403);
  // Egen skole: Elev ja, Vejleder (egen) nej.
  await db.run(sql`update session set active_organization_id = 's1' where user_id = 'laerer'`);
  assert.equal((await call("/view-as", cookie, { role: "workspace_admin" })).status, 403);
  assert.equal((await call("/view-as", cookie, { role: "student" })).status, 200);
});

test("e-mail-OTP: højst 3 forkerte gæt, så er koden død (også den rigtige)", async () => {
  const email = "elev@test.dk";
  await ctx.internalAdapter.createVerificationValue({
    identifier: `sign-in-otp-${email}`,
    value: "123456:0",
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  const ip = nextIp();
  for (const otp of ["000000", "111111", "222222"]) {
    const r = await call("/sign-in/email-otp", "", { email, otp }, ip);
    assert.notEqual(r.status, 200);
  }
  const right = await call("/sign-in/email-otp", "", { email, otp: "123456" }, ip);
  assert.notEqual(right.status, 200, "rigtig kode efter 3 forkerte gæt skal afvises");
});

test("e-mail-OTP: udløbet kode afvises", async () => {
  const email = "elev2@test.dk";
  await ctx.internalAdapter.createVerificationValue({
    identifier: `sign-in-otp-${email}`,
    value: "654321:0",
    expiresAt: new Date(Date.now() - 1000),
  });
  const r = await call("/sign-in/email-otp", "", { email, otp: "654321" });
  assert.notEqual(r.status, 200);
});

test("kodeords-login: rate limit pr. IP (5 pr. minut)", async () => {
  const ip = nextIp();
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    const r = await call("/sign-in/email", "", { email: "elev@test.dk", password: `forkert-${i}` }, ip);
    statuses.push(r.status);
  }
  assert.ok(statuses.includes(429), `ingen 429: ${statuses.join(",")}`);
});

test("session-cookie: HttpOnly, Secure, SameSite=Lax, delt domæne", async () => {
  const { setCookies } = await signIn("elev");
  const token = setCookies.find((c) => /session_token=/.test(c));
  assert.ok(token, setCookies.join("\n"));
  assert.match(token!, /HttpOnly/i);
  assert.match(token!, /Secure/i);
  assert.match(token!, /SameSite=Lax/i);
  assert.match(token!, /Domain=\.?simulant\.shop/i);
});

test("session-fiksering: login udsteder altid et nyt token (et medsendt token genbruges ikke)", async () => {
  const first = await signIn("elev");
  const res = await auth.handler(new Request("https://login.simulant.shop/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, cookie: first.cookie, "x-forwarded-for": nextIp() },
    body: JSON.stringify({ email: "elev@test.dk", password: PW }),
  }));
  assert.equal(res.status, 200);
  const tok = (c: string) => /session_token=([^;]+)/.exec(c)?.[1];
  const a = tok(first.cookie);
  const b = res.headers.getSetCookie().map((c) => tok(c)).find(Boolean);
  assert.ok(a && b);
  assert.notEqual(a, b);
});

test("CSRF: POST fra fremmed origin afvises", async () => {
  const { cookie } = await signIn("elev");
  const res = await auth.handler(new Request("https://login.simulant.shop/api/auth/update-user", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example", cookie, "x-forwarded-for": nextIp() },
    body: JSON.stringify({ name: "Hacket" }),
  }));
  assert.equal(res.status, 403);
  const [u] = await db.all<{ name: string }>(sql`select name from user where id = 'elev'`);
  assert.notEqual(u.name, "Hacket");
});

test("OAuth: almindelige brugere kan ikke oprette OAuth-klienter (phishing via login-sidens samtykke)", async () => {
  const { cookie } = await signIn("elev");
  const res = await call("/oauth2/create-client", cookie, {
    client_name: "Nordbank",
    redirect_uris: ["https://evil.example/cb"],
  });
  assert.ok(res.status === 401 || res.status === 403, `status ${res.status}: ${await res.clone().text()}`);
  const rows = await db.all(sql`select client_id from oauth_client`);
  assert.equal(rows.length, 0);
  // Heller ikke ressourcer.
  const list = await call("/oauth2/get-clients", cookie);
  assert.ok(list.status === 401 || list.status === 403, `get-clients ${list.status}`);
});

test("OAuth: platformens superadmin kan stadig oprette en klient", async () => {
  const { cookie } = await signIn("sa");
  const res = await call("/oauth2/create-client", cookie, { client_name: "Intern", redirect_uris: ["https://console.simulant.shop/cb"] });
  assert.equal(res.status, 201, await res.clone().text());
});
