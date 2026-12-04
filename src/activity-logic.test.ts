import assert from "node:assert/strict";
import test from "node:test";
import { appProgress, countsAsNewMinute, danishDay, isInactive, leaderboard, sanitizeMetadata, ACTION_PATTERN } from "./activity-logic";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 4, 12);

test("fremgang tæller kun nøglehandlinger", () => {
  const p = appProgress(
    { app: "nordbank", actions: 9, distinctActions: ["transfer.sent", "x.viewed"], minutes: 5, activeDays: 2, firstAt: 1, lastAt: 2 },
    { app: "nordbank", name: "Nordbank", keyActions: [{ action: "transfer.sent", label: "a" }, { action: "card.created", label: "b" }] },
  );
  assert.equal(p.coverage, 0.5);
  assert.deepEqual(p.missing.map((m) => m.action), ["card.created"]);
  assert.equal(appProgress({ ...p, app: "ukendt" }, undefined).coverage, null);
});

test("inaktiv efter mere end 60 dage", () => {
  assert.equal(isInactive(now - 60 * DAY, now), false);
  assert.equal(isInactive(now - 61 * DAY, now), true);
  assert.equal(isInactive(null, now), true);
});

test("rangliste udelader inaktive og deler placering ved lige point", () => {
  const base = { name: null, email: null, minutes: 0 };
  const lb = leaderboard(
    [
      { ...base, userId: "a", actions: 10, activeDays: 3, apps: 2, coverage: 0.5, lastAt: now - DAY },
      { ...base, userId: "b", actions: 10, activeDays: 3, apps: 2, coverage: 0.5, lastAt: now - 2 * DAY },
      { ...base, userId: "c", actions: 1, activeDays: 1, apps: 1, coverage: 0, lastAt: now - DAY },
      { ...base, userId: "d", actions: 500, activeDays: 50, apps: 9, coverage: 1, lastAt: now - 90 * DAY },
    ],
    now,
  );
  assert.deepEqual(lb.ranked.map((r) => [r.userId, r.rank]), [["a", 1], ["b", 1], ["c", 3]]);
  assert.deepEqual(lb.inactive.map((r) => r.userId), ["d"]);
});

test("presence: nyt minut ved ca. 60 s (55 s tolerance for drift)", () => {
  assert.equal(countsAsNewMinute(now - 30_000, now), false);
  assert.equal(countsAsNewMinute(now - 54_999, now), false);
  assert.equal(countsAsNewMinute(now - 59_000, now), true);
  assert.equal(countsAsNewMinute(now - 60_000, now), true);
});

test("dansk dag", () => {
  assert.equal(danishDay(Date.UTC(2026, 11, 4, 23, 30)), "2026-12-05");
});

test("metadata uden hemmeligheder", () => {
  const m = JSON.parse(sanitizeMetadata({ amount: 100, password: "x", cardNumber: "4111", note: "hej" })!);
  assert.deepEqual(m, { amount: 100, note: "hej" });
  assert.equal(sanitizeMetadata(undefined), null);
  const k = JSON.parse(sanitizeMetadata({ companyId: 1, companyName: "A", spanish: true, pan: "x", cardPin: "1", user_cpr: "2", apiKey: "k", accessToken: "t" })!);
  assert.deepEqual(k, { companyId: 1, companyName: "A", spanish: true });
});

test("action-navne", () => {
  assert.ok(ACTION_PATTERN.test("order.created"));
  assert.ok(ACTION_PATTERN.test("bank.transfer.sent"));
  assert.ok(!ACTION_PATTERN.test("Order Created"));
  assert.ok(!ACTION_PATTERN.test("order"));
});
