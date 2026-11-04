import assert from "node:assert/strict";
import test from "node:test";
import { scopedIdTokenProfile } from "./id-token-profile.ts";

const user = { email: "student@example.test", emailVerified: false, name: "Test Student", image: null };

test("shop profile claims require the granted scope and preserve verification", () => {
  assert.deepEqual(scopedIdTokenProfile(user, ["openid"]), {});
  assert.deepEqual(scopedIdTokenProfile(user, ["email"]), { email: user.email, email_verified: false });
  assert.deepEqual(scopedIdTokenProfile(user, ["profile"]), { name: user.name });
  assert.deepEqual(scopedIdTokenProfile({ ...user, emailVerified: true }, ["email"]), { email: user.email, email_verified: true });
  assert.equal("sub" in scopedIdTokenProfile(user, ["openid", "email", "profile"]), false);
});
