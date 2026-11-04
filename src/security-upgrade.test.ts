import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@libsql/client";
import { hashPassword } from "better-auth/crypto";
import { createLocalJWKSet, jwtVerify } from "jose";
import { migrateBetterAuth17 } from "../scripts/migrate-better-auth-1.7.ts";

test("1.6 database upgrades without credential changes; password, SSO, permissions and logout work", async () => {
  const dir = mkdtempSync(join(tmpdir(), "simulant-auth-security-"));
  const url = `file:${join(dir, "auth.db")}`;
  const client = createClient({ url });
  for (const file of ["0000_mature_quasar.sql", "0001_member_userid_orgid_idx.sql", "0002_oauth_session_cascade_indexes.sql"]) {
    for (const sql of readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8").split("--> statement-breakpoint").filter(s => s.trim())) await client.execute(sql);
  }
  // Historical production columns already exist. Never fail on or replace them.
  await client.execute("ALTER TABLE oauth_client ADD jwks text");
  await client.execute("ALTER TABLE oauth_client ADD jwks_uri text");
  const password = "Isolated-Test-Only-Do-Not-Use";
  const secret = "isolated-client-secret-do-not-use";
  const now = Date.now();
  const hash = await hashPassword(password);
  await client.execute({ sql: "INSERT INTO user(id,name,email,email_verified,created_at,updated_at,role) VALUES(?,?,?,1,?,?,'user')", args: ["test-user", "Test Student", "student@example.test", now, now] });
  await client.execute({ sql: "INSERT INTO account(id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES('test-account','test-user','credential','test-user',?,?,?)", args: [hash, now, now] });
  await client.execute({ sql: "INSERT INTO organization(id,name,slug,created_at) VALUES('test-org','Test School','test-school',?)", args: [now] });
  await client.execute({ sql: "INSERT INTO member(id,organization_id,user_id,role,created_at) VALUES('test-member','test-org','test-user','student',?)", args: [now] });
  await client.execute({ sql: "INSERT INTO oauth_client(id,client_id,client_secret,skip_consent,public,require_pkce,scopes,redirect_uris,grant_types,response_types,token_endpoint_auth_method,metadata,created_at,updated_at) VALUES('test-client','test-client',?,1,0,1,?,?,?,?,?,?,?,?)", args: [createHash("sha256").update(secret).digest("base64url"), JSON.stringify(["openid", "email", "profile"]), JSON.stringify(["https://test-shop.simulant.shop/callback"]), JSON.stringify(["authorization_code"]), JSON.stringify(["code"]), "client_secret_basic", JSON.stringify({ organizationId: "test-org" }), now, now] });
  const before = JSON.stringify((await client.execute("SELECT password FROM account")).rows);
  const first = await migrateBetterAuth17(client);
  assert.equal(first.skipped, 2);
  assert.equal((await client.execute("SELECT application_type FROM oauth_client")).rows[0].application_type, "web");
  assert.equal(JSON.stringify((await client.execute("SELECT password FROM account")).rows), before);
  const second = await migrateBetterAuth17(client);
  assert.ok(second.skipped > first.skipped);

  Object.assign(process.env, { SIMULANT_AUTH_DB_URL: url, SIMULANT_AUTH_DB_TOKEN: "test-only", BETTER_AUTH_SECRET: "isolated-auth-secret-at-least-32-characters", BETTER_AUTH_URL: "https://login.simulant.shop" });
  const { auth } = await import("./auth.ts");
  const jar = new Map<string, string>();
  const request = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("origin", "https://login.simulant.shop");
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const r = await auth.handler(new Request(`https://login.simulant.shop/api/auth${path}`, { ...init, headers }));
    for (const line of r.headers.getSetCookie()) { const [pair] = line.split(";"); const i = pair.indexOf("="); jar.set(pair.slice(0, i), pair.slice(i + 1)); }
    return r;
  };
  const login = await request("/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "student@example.test", password }) });
  assert.equal(login.status, 200, await login.clone().text());
  const session = await request("/get-session?disableCookieCache=true");
  assert.equal((await session.json()).user.id, "test-user");
  const admin = await request("/admin/list-users");
  assert.equal(admin.status, 403);

  const verifier = "a".repeat(64);
  const params = new URLSearchParams({ client_id: "test-client", redirect_uri: "https://test-shop.simulant.shop/callback", response_type: "code", scope: "openid email profile", state: "isolated-state", nonce: "isolated-nonce", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" });
  const authorization = await request(`/oauth2/authorize?${params}`);
  const authorizationBody = authorization.status === 200 ? await authorization.clone().json() : null;
  const location = authorization.headers.get("location") ?? authorizationBody?.url;
  assert.ok(location, `Authorization HTTP ${authorization.status}: ${await authorization.text()}`);
  const code = new URL(location).searchParams.get("code");
  assert.ok(code);
  const exchange = await request("/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`test-client:${secret}`).toString("base64")}` }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: "https://test-shop.simulant.shop/callback", code_verifier: verifier }) });
  assert.equal(exchange.status, 200, await exchange.clone().text());
  const tokens = await exchange.json();
  const keys = await (await request("/jwks")).json();
  const { payload } = await jwtVerify(tokens.id_token, createLocalJWKSet(keys), { issuer: "https://login.simulant.shop/api/auth", audience: "test-client" });
  assert.equal(payload.sub, "test-user");
  assert.equal(payload.email, "student@example.test");
  assert.equal(payload.name, "Test Student");
  assert.equal(payload.email_verified, true);
  assert.equal(payload.simulant_role, "student");
  assert.equal(payload.nonce, "isolated-nonce");
  const userInfo = await request("/oauth2/userinfo", { headers: { authorization: `Bearer ${tokens.access_token}` } });
  assert.equal(userInfo.status, 200, await userInfo.clone().text());
  assert.equal((await userInfo.json()).sub, "test-user");
  const replay = await request("/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`test-client:${secret}`).toString("base64")}` }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: "https://test-shop.simulant.shop/callback", code_verifier: verifier }) });
  assert.equal(replay.status, 400);
  const logout = await request("/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(logout.status, 200);
  const ended = await request("/get-session?disableCookieCache=true");
  assert.equal(await ended.json(), null);
  client.close();
});
