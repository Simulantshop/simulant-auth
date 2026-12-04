// Sideskift pr. trin i rundturen: hvornår siden åbnes, og at ventetiden altid slutter.
import assert from "node:assert/strict";
import test from "node:test";
import {
  TOUR_ROUTE_TIMEOUT_MS,
  buildForcedTour,
  isOnRoute,
  isTourRoute,
  planTourStep,
  waitForTourTarget,
} from "./onboarding-tour.ts";
import { resolveStepTarget } from "./onboarding-tour-layout.ts";
import { JOURNEY_HOME } from "./onboarding.ts";

/** Falske timere: tiden går kun, når testen kalder advance(). */
function fakeTimers() {
  let now = 0;
  let seq = 0;
  const queue = new Map<number, { at: number; cb: () => void }>();
  return {
    timers: {
      setTimeout: (cb: () => void, ms: number) => {
        const id = ++seq;
        queue.set(id, { at: now + ms, cb });
        return id;
      },
      clearTimeout: (id: unknown) => {
        queue.delete(id as number);
      },
    },
    get now() {
      return now;
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...queue.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        queue.delete(due[0]);
        now = due[1].at;
        due[1].cb();
      }
      now = end;
    },
    get pending() {
      return queue.size;
    },
  };
}

const flush = () => new Promise((r) => setImmediate(r));

test("isOnRoute: same path (trailing slash ignored), query params must match, hash ignored", () => {
  assert.equal(isOnRoute({ pathname: "/laan" }, "/laan"), true);
  assert.equal(isOnRoute({ pathname: "/laan/" }, "/laan"), true);
  assert.equal(isOnRoute({ pathname: "/" }, "/"), true);
  assert.equal(isOnRoute({ pathname: "/laan/3" }, "/laan"), false);
  assert.equal(isOnRoute({ pathname: "/" }, "/laan"), false);
  assert.equal(isOnRoute({ pathname: "/transactions", search: "" }, "/transactions?direction=in"), false);
  assert.equal(isOnRoute({ pathname: "/transactions", search: "?direction=out" }, "/transactions?direction=in"), false);
  assert.equal(isOnRoute({ pathname: "/transactions", search: "?page=2&direction=in" }, "/transactions?direction=in"), true);
  assert.equal(isOnRoute({ pathname: "/transactions", search: "?direction=in" }, "/transactions"), true);
  assert.equal(isOnRoute({ pathname: "/cards" }, "/cards#bestil"), true);
});

test("isTourRoute: only internal paths", () => {
  assert.equal(isTourRoute("/admin/audit"), true);
  assert.equal(isTourRoute("https://evil.example/x"), false);
  assert.equal(isTourRoute("//evil.example/x"), false);
  assert.equal(isTourRoute("laan"), false);
  assert.equal(isTourRoute(undefined), false);
  // Absolutte adresser bliver aldrig til et sideskift.
  assert.deepEqual(planTourStep({ steps: [{ route: "https://evil.example" }], to: 0, location: { pathname: "/" } }), {
    kind: "show",
    index: 0,
    navigate: null,
  });
});

test("planTourStep: navigate only when the step has a route and the user is elsewhere", () => {
  const tour = buildForcedTour({
    tour: "bank",
    next: JOURNEY_HOME,
    steps: [
      { title: "Velkommen", content: "" },
      { title: "Lån", content: "", route: "/laan", selector: '[data-tour="loans"]' },
      { title: "Ind", content: "", route: "/transactions?direction=in" },
    ],
  });
  assert.equal(tour.steps[1].route, "/laan");
  assert.equal("route" in tour.steps[0], false);
  const at = (pathname: string, search = "") => ({ pathname, search });
  assert.deepEqual(planTourStep({ steps: tour.steps, to: 0, location: at("/cards") }), { kind: "show", index: 0, navigate: null });
  assert.deepEqual(planTourStep({ steps: tour.steps, to: 1, location: at("/") }), { kind: "show", index: 1, navigate: "/laan" });
  assert.deepEqual(planTourStep({ steps: tour.steps, to: 1, location: at("/laan") }), { kind: "show", index: 1, navigate: null });
  assert.deepEqual(planTourStep({ steps: tour.steps, to: 2, location: at("/transactions") }), {
    kind: "show",
    index: 2,
    navigate: "/transactions?direction=in",
  });
  // Det afsluttende "Næste"-trin flytter aldrig siden, heller ikke hvis nogen har givet det en route.
  const last = tour.steps.length - 1;
  assert.equal(tour.steps[last].forced.kind, "next");
  const withRoute = tour.steps.map((s, i) => (i === last ? { ...s, route: "/" } : s));
  assert.deepEqual(planTourStep({ steps: withRoute, to: last, location: at("/laan") }), { kind: "show", index: last, navigate: null });
  // Ud over enderne.
  assert.deepEqual(planTourStep({ steps: tour.steps, to: -1, location: at("/") }), { kind: "none" });
  assert.deepEqual(planTourStep({ steps: tour.steps, to: tour.steps.length, location: at("/") }), { kind: "complete" });
});

test("waitForTourTarget: resolves as soon as the target is ready (woken by subscribe)", async () => {
  const clock = fakeTimers();
  let ready = false;
  let wake: () => void = () => undefined;
  let unsubscribed = false;
  const p = waitForTourTarget({
    ready: () => ready,
    timers: clock.timers,
    subscribe: (w) => {
      wake = w;
      return () => {
        unsubscribed = true;
      };
    },
  });
  clock.advance(300);
  ready = true;
  wake();
  assert.equal(await p, "ready");
  assert.equal(unsubscribed, true);
  assert.equal(clock.pending, 0, "no timers left behind");
});

test("waitForTourTarget: polls without subscribe", async () => {
  const clock = fakeTimers();
  let checks = 0;
  const p = waitForTourTarget({ ready: () => ++checks >= 4, timers: clock.timers, intervalMs: 100 });
  clock.advance(1000);
  assert.equal(await p, "ready");
  assert.equal(clock.pending, 0);
});

test("waitForTourTarget: target never appears → timeout after ~4 s, never hangs", async () => {
  const clock = fakeTimers();
  let result: string | null = null;
  void waitForTourTarget({ ready: () => false, timers: clock.timers }).then((r) => (result = r));
  clock.advance(TOUR_ROUTE_TIMEOUT_MS - 1);
  await flush();
  assert.equal(result, null);
  clock.advance(1);
  await flush();
  assert.equal(result, "timeout");
  assert.equal(clock.pending, 0);
});

test("waitForTourTarget: settled page without target gives up early; throwing checks count as not ready", async () => {
  const clock = fakeTimers();
  const p = waitForTourTarget({
    ready: () => {
      throw new Error("ugyldig selektor");
    },
    settled: () => clock.now >= 1500,
    timers: clock.timers,
  });
  clock.advance(1600);
  assert.equal(await p, "settled");
  assert.equal(clock.pending, 0);
});

test("waitForTourTarget: already ready → immediately; aborted (tour closed) → stops", async () => {
  assert.equal(await waitForTourTarget({ ready: () => true }), "ready");
  const clock = fakeTimers();
  const ctrl = new AbortController();
  const p = waitForTourTarget({ ready: () => false, timers: clock.timers, signal: ctrl.signal });
  clock.advance(200);
  ctrl.abort();
  assert.equal(await p, "aborted");
  assert.equal(clock.pending, 0);
  const pre = new AbortController();
  pre.abort();
  assert.equal(await waitForTourTarget({ ready: () => false, signal: pre.signal }), "aborted");
});

test("resolveStepTarget: visible target kept, hidden one via menu button, missing → centred", () => {
  const step = { selector: "#target", side: "right", route: "/laan", title: "Lån" };
  assert.deepEqual(resolveStepTarget(step, { isVisible: (s) => s === "#target" }), step);
  assert.deepEqual(resolveStepTarget(step, { isVisible: (s) => s === "#menu", menuToggle: "#menu" }), {
    route: "/laan",
    title: "Lån",
    selector: "#menu",
    side: "bottom",
    menuNote: true,
  });
  assert.deepEqual(resolveStepTarget(step, { isVisible: () => false, menuToggle: "#menu" }), { route: "/laan", title: "Lån", side: "right" });
  const centred: { title: string; selector?: string } = { title: "Velkommen" };
  assert.equal(resolveStepTarget(centred, { isVisible: () => true }), centred);
});
