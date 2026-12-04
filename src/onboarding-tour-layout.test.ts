import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseTourTarget,
  floatScrollBy,
  placeFloatingCard,
  planSheet,
  resolveTourTargets,
  sheetMaxHeight,
} from "./onboarding-tour-layout.ts";

const phone = { width: 390, height: 844 };
const tablet = { width: 820, height: 1180 };
const desktop = { width: 1440, height: 900 };

test("planSheet: target already free above a bottom sheet → no scroll", () => {
  const plan = planSheet({ target: { left: 10, top: 80, width: 100, height: 40 }, viewport: phone, sheetHeight: 400, topInset: 56 });
  assert.deepEqual(plan, { edge: "bottom", scrollBy: 0 });
});

test("planSheet: target low on the page is scrolled up above the bottom sheet", () => {
  const plan = planSheet({ target: { left: 10, top: 700, width: 300, height: 60 }, viewport: phone, sheetHeight: 400, topInset: 56 });
  assert.equal(plan.edge, "bottom");
  const top = 700 - plan.scrollBy;
  assert.ok(top >= 56 && top + 60 <= 844 - 400, `target at ${top}`);
});

test("planSheet: at the end of the page (cannot scroll) → sheet on top", () => {
  const plan = planSheet({
    target: { left: 10, top: 760, width: 300, height: 50 },
    viewport: phone,
    sheetHeight: 400,
    scrollRoom: { up: 900, down: 0 },
  });
  assert.equal(plan.edge, "top");
  const top = 760 - plan.scrollBy;
  assert.ok(top >= 400 && top + 50 <= 844);
});

test("planSheet: fixed bottom nav → top sheet, no scroll; fixed header → bottom sheet", () => {
  assert.deepEqual(planSheet({ target: { left: 0, top: 790, width: 80, height: 54 }, viewport: phone, sheetHeight: 380, fixed: true }), { edge: "top", scrollBy: 0 });
  assert.deepEqual(planSheet({ target: { left: 330, top: 8, width: 44, height: 44 }, viewport: phone, sheetHeight: 380, fixed: true }), { edge: "bottom", scrollBy: 0 });
});

test("planSheet: sheet height is capped", () => {
  assert.equal(sheetMaxHeight(phone), Math.round(844 * 0.55));
  const plan = planSheet({ target: { left: 0, top: 300, width: 300, height: 100 }, viewport: phone, sheetHeight: 2000 });
  assert.equal(plan.edge, "bottom");
});

test("planSheet: no target → bottom sheet", () => {
  assert.deepEqual(planSheet({ target: null, viewport: phone, sheetHeight: 300 }), { edge: "bottom", scrollBy: 0 });
});

test("placeFloatingCard: preferred side when it fits", () => {
  const p = placeFloatingCard({ target: { left: 20, top: 200, width: 220, height: 40 }, card: { width: 380, height: 300 }, viewport: desktop, preferred: "right" });
  assert.equal(p.side, "right");
  assert.equal(p.left, 20 + 220 + 14);
});

test("placeFloatingCard: never outside the viewport, docks when nothing fits", () => {
  // Target covers almost the whole tablet width: no room on any side.
  const p = placeFloatingCard({ target: { left: 10, top: 300, width: 800, height: 600 }, card: { width: 400, height: 420 }, viewport: tablet, preferred: "right" });
  assert.ok(p.side === "dock-top" || p.side === "dock-bottom" || p.side === "top" || p.side === "bottom");
  assert.ok(p.left >= 12 && p.left + 400 <= 820 - 12);
  assert.ok(p.top >= 12);
  // The card does not cover the target.
  const t = { top: 300, bottom: 900 };
  assert.ok(p.top + Math.min(420, p.maxHeight) <= t.top || p.top >= t.bottom, JSON.stringify(p));
});

test("placeFloatingCard: header target on a tablet → below it", () => {
  const p = placeFloatingCard({ target: { left: 700, top: 10, width: 40, height: 40 }, card: { width: 380, height: 400 }, viewport: tablet, preferred: "bottom" });
  assert.equal(p.side, "bottom");
  assert.ok(p.left + 380 <= 820 - 12);
});

test("placeFloatingCard: centred without target", () => {
  const p = placeFloatingCard({ target: null, card: { width: 380, height: 300 }, viewport: desktop });
  assert.equal(p.side, "center");
  assert.equal(p.left, Math.round((1440 - 380) / 2));
});

test("floatScrollBy: 0 when visible, centres otherwise, 0 for fixed", () => {
  assert.equal(floatScrollBy({ target: { left: 0, top: 100, width: 10, height: 10 }, viewport: desktop }), 0);
  const d = floatScrollBy({ target: { left: 0, top: 1500, width: 10, height: 100 }, viewport: desktop });
  assert.equal(1500 - d, Math.round(12 + (900 - 24 - 100) / 2));
  assert.equal(floatScrollBy({ target: { left: 0, top: 1500, width: 10, height: 100 }, viewport: desktop, fixed: true }), 0);
});

test("chooseTourTarget / resolveTourTargets: hidden target moves to the menu button", () => {
  const visible = new Set(["#menu", "#ok"]);
  const isVisible = (s: string) => visible.has(s);
  assert.deepEqual(chooseTourTarget({ selector: "#ok", menuToggle: "#menu", isVisible }), { selector: "#ok", viaMenu: false });
  assert.deepEqual(chooseTourTarget({ selector: "#hidden", menuToggle: "#menu", isVisible }), { selector: "#menu", viaMenu: true });
  assert.deepEqual(chooseTourTarget({ selector: "#hidden", isVisible }), { viaMenu: false });
  assert.deepEqual(chooseTourTarget({ selector: "#hidden", menuToggle: "#gone", isVisible }), { viaMenu: false });
  assert.deepEqual(chooseTourTarget({ selector: "[bad", isVisible: () => { throw new Error("bad"); } }), { viaMenu: false });

  const tour = resolveTourTargets(
    { tour: "x", steps: [{ selector: "#ok", side: "right" }, { selector: "#hidden", side: "right" }, { title: "c" }, { selector: "#gone" }] as { selector?: string }[] },
    { isVisible, menuToggle: "#menu" },
  );
  assert.deepEqual(tour.steps[0], { selector: "#ok", side: "right" });
  assert.deepEqual(tour.steps[1], { selector: "#menu", side: "bottom", menuNote: true });
  assert.deepEqual(tour.steps[2], { title: "c" });
  assert.deepEqual(tour.steps[3], { selector: "#menu", side: "bottom", menuNote: true });
  const desktopTour = resolveTourTargets({ tour: "x", steps: [{ selector: "#gone" }] }, { isVisible: (s) => s === "#ok", menuToggle: "#menu" });
  assert.deepEqual(desktopTour.steps[0], {});
});
