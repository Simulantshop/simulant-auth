import assert from "node:assert/strict";
import test from "node:test";
import { ACTION_PATTERN } from "./activity-logic";
import { ACTIVITY_CATALOG } from "./activity-catalog";

/** Samme slugs som My Simulants app-liste (simulant-my/src/lib/apps.ts) + chat og simulishop. */
const APP_SLUGS = new Set([
  "nordbank", "skat", "expense", "forhandler", "task", "shipping", "efforsikring", "simsign", "virk",
  "teachbase", "nemrefusion", "salary", "simdesk", "klaviyo", "pos", "chat", "simulishop",
]);

test("katalogets app-slugs svarer til My Simulants slugs", () => {
  for (const [key, c] of Object.entries(ACTIVITY_CATALOG)) {
    assert.equal(key, c.app);
    assert.ok(APP_SLUGS.has(c.app), `ukendt app-slug: ${c.app}`);
  }
});

test("nøglehandlinger har gyldige navne, ingen dubletter og guide-links på manualen", () => {
  for (const c of Object.values(ACTIVITY_CATALOG)) {
    const seen = new Set<string>();
    for (const k of c.keyActions) {
      assert.match(k.action, ACTION_PATTERN, `${c.app}: ${k.action}`);
      assert.ok(!seen.has(k.action), `${c.app}: dublet ${k.action}`);
      seen.add(k.action);
      if (k.guide) assert.match(k.guide, /^https:\/\/manual\.simulant\.shop\/(student|teacher)(\/[a-z0-9-]+)*$/, `${c.app}: ${k.guide}`);
    }
  }
});

test("Expense: lån (loan.created) har en dansk tekst og tæller som nøglehandling", () => {
  const loan = ACTIVITY_CATALOG.expense.keyActions.find((k) => k.action === "loan.created");
  assert.equal(loan?.label, "Opret et lån");
  assert.ok(ACTIVITY_CATALOG.expense.keyActions.some((k) => k.action === "template.create"));
});

test("Virk og Shipping: ejere, årsrapport og afhentning tæller som nøglehandlinger", () => {
  const virk = ACTIVITY_CATALOG.virk.keyActions.map((k) => k.action);
  for (const a of ["company_people.updated", "annual_report.draft_created", "annual_report.pdf_attached", "annual_report.submitted"]) assert.ok(virk.includes(a), a);
  const shipping = ACTIVITY_CATALOG.shipping.keyActions.map((k) => k.action);
  for (const a of ["pickup.booked", "pickup.cancelled"]) assert.ok(shipping.includes(a), a);
});
