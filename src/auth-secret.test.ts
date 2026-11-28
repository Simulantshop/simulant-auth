import { test } from "node:test";
import assert from "node:assert/strict";
import { requireAuthSecret } from "./auth-secret.ts";

test("afviser manglende, kort og standardværdi", () => {
  assert.throws(() => requireAuthSecret(undefined), /mangler/);
  assert.throws(() => requireAuthSecret("kort"), /mangler/);
  assert.throws(() => requireAuthSecret("better-auth-secret-123456789"), /mangler/);
});

test("accepterer en ny, lang nøgle", () => {
  const s = "x".repeat(44);
  assert.equal(requireAuthSecret(s), s);
});

test("under next build uden nøgle kastes ikke", () => {
  process.env.NEXT_PHASE = "phase-production-build";
  try { assert.ok(requireAuthSecret(undefined)); } finally { delete process.env.NEXT_PHASE; }
});
