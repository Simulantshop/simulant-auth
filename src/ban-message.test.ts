import { test } from "node:test";
import assert from "node:assert/strict";
import { bannedUserMessage, DEFAULT_BANNED_MESSAGE } from "./ban-message";

test("viser årsagen ved automatisk deaktivering", () => {
  assert.equal(
    bannedUserMessage("Deaktiveret efter 90 dages inaktivitet – kontakt din vejleder for at åbne kontoen igen"),
    "Din konto er lukket: Deaktiveret efter 90 dages inaktivitet – kontakt din vejleder for at åbne kontoen igen.",
  );
});

test("falder tilbage til en dansk standardtekst", () => {
  assert.equal(bannedUserMessage(null), DEFAULT_BANNED_MESSAGE);
  assert.equal(bannedUserMessage("  "), DEFAULT_BANNED_MESSAGE);
  assert.equal(bannedUserMessage("Disabled by superadmin"), DEFAULT_BANNED_MESSAGE);
});
