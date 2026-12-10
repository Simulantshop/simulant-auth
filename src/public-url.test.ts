import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { invitationUrl } from "./public-url";

const original = process.env.BETTER_AUTH_URL;
afterEach(() => {
  if (original === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = original;
});

describe("invitationslink", () => {
  it("bruger ?invitationId=, som login-appens side læser", () => {
    process.env.BETTER_AUTH_URL = "https://login.simulant.shop/";
    assert.equal(
      invitationUrl("abc-123"),
      "https://login.simulant.shop/auth/accept-invitation?invitationId=abc-123",
    );
    // Før: /auth/accept-invitation/abc-123, som ikke findes i login-appen.
    assert.ok(!invitationUrl("abc-123").includes("/accept-invitation/"));
  });

  it("falder tilbage til login.simulant.shop og koder id'et", () => {
    delete process.env.BETTER_AUTH_URL;
    assert.equal(
      invitationUrl("a b&c"),
      "https://login.simulant.shop/auth/accept-invitation?invitationId=a%20b%26c",
    );
  });
});
