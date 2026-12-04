import assert from "node:assert/strict";
import test from "node:test";
import {
  JOURNEY_HOME,
  JOURNEY_SYSTEMS,
  isSystemDone,
  isValidSystemSlug,
  journeySystemName,
  localizeJourneySystem,
  journeyStatus,
  parseLiveSystems,
  nextSystemAfter,
  onboardingJourney,
  type OnboardingProgress,
} from "./onboarding";
import {
  FORCED_CARD_LABELS_DA,
  FORCED_CARD_LABELS_EN,
  FORCED_TOUR_LABELS_DA,
  FORCED_TOUR_LABELS_EN,
  FORCED_TOUR_PROVIDER_PROPS,
  buildForcedTour,
  forcedCardModel,
  forcedTourHandlers,
  rememberTourClosed,
  resolveMissingTargets,
  shouldAutoStartTour,
  wasTourClosedThisSession,
} from "./onboarding-tour";

const ALL = ["nordbank", "skat", "expense", "forhandler", "task", "docs", "shipping", "efforsikring", "simsign", "virk", "teachbase", "nemrefusion", "salary", "simdesk", "klaviyo", "pos"];
const slugs = (j: { slug: string }[]) => j.map((s) => s.slug);
const done = (system: string, version = 1): OnboardingProgress => ({ system, startedAt: new Date(0), completedAt: new Date(1), version });
const started = (system: string): OnboardingProgress => ({ system, startedAt: new Date(0), completedAt: null, version: 1 });

test("journey always starts in My Simulant, also without a school", () => {
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: [] })), ["my"]);
  assert.deepEqual(slugs(onboardingJourney({ role: null, enabledSystems: null })), ["my"]);
  assert.equal(onboardingJourney({ role: "superadmin", enabledSystems: ALL })[0].slug, JOURNEY_HOME.slug);
});

test("student journey: only enabled systems, no Console or Teachbase", () => {
  const j = slugs(onboardingJourney({ role: "student", enabledSystems: ALL }));
  assert.deepEqual(j, ["my", "task", "docs", "virk", "nordbank", "forhandler", "simulishop", "pos", "shipping", "expense", "salary", "skat", "nemrefusion", "efforsikring", "simsign", "simdesk", "klaviyo", "insights"]);
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: ["skat", "nordbank"] })), ["my", "nordbank", "skat", "insights"]);
});

test("elevansvarlig gets Console but not Teachbase", () => {
  const j = slugs(onboardingJourney({ role: "student_manager", enabledSystems: ALL }));
  assert.equal(j[1], "console");
  assert.ok(!j.includes("teachbase"));
});

test("lærer and superadmin get Console and Teachbase (when enabled) right after My", () => {
  for (const role of ["workspace_admin", "superadmin"]) {
    const j = slugs(onboardingJourney({ role, enabledSystems: ALL }));
    assert.deepEqual(j.slice(0, 3), ["my", "console", "teachbase"]);
  }
  assert.ok(!slugs(onboardingJourney({ role: "workspace_admin", enabledSystems: ["nordbank"] })).includes("teachbase"));
});

test("Insights comes last and only when the school has at least one system", () => {
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: [] })), ["my"]);
  assert.deepEqual(slugs(onboardingJourney({ role: "workspace_admin", enabledSystems: [] })), ["my", "console"]);
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: ["pos"] })), ["my", "pos", "insights"]);
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: ["pos"], liveSystems: ["pos"] })), ["my", "pos"]);
  assert.equal(JOURNEY_SYSTEMS.at(-1)?.slug, "insights");
});

test("unknown role is treated as student; unknown entitlements are ignored", () => {
  assert.deepEqual(slugs(onboardingJourney({ role: "owner", enabledSystems: ["nordbank", "made-up"] })), ["my", "nordbank", "insights"]);
});

test("liveSystems limits the journey to systems with a live tour; My is always included", () => {
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: ALL, liveSystems: ["nordbank"] })), ["my", "nordbank"]);
  assert.deepEqual(slugs(onboardingJourney({ role: "student", enabledSystems: ["skat"], liveSystems: ["nordbank"] })), ["my"]);
  assert.equal(onboardingJourney({ role: "student", enabledSystems: ALL, liveSystems: null }).length, 18);
  assert.deepEqual(parseLiveSystems(undefined), ["my"]);
  assert.deepEqual(parseLiveSystems(" Nordbank, skat,../x "), ["my", "nordbank", "skat"]);
  assert.deepEqual(parseLiveSystems("my,task"), ["my", "task"]);
  assert.equal(parseLiveSystems("*"), null);
});

test("journey systems have https URLs on Simulant domains and unique slugs", () => {
  const seen = new Set<string>();
  for (const s of JOURNEY_SYSTEMS) {
    assert.ok(!seen.has(s.slug), s.slug);
    seen.add(s.slug);
    const u = new URL(s.url);
    assert.equal(u.protocol, "https:");
    assert.ok(u.hostname.endsWith(".simulant.shop"), s.url);
    assert.ok(isValidSystemSlug(s.slug));
  }
});

test("started never counts as seen; completed does; version gate", () => {
  assert.equal(isSystemDone([started("my")], "my"), false);
  assert.equal(isSystemDone([done("my")], "my"), true);
  assert.equal(isSystemDone([done("my", 1)], "my", { my: 2 }), false);
  assert.equal(isSystemDone([done("my", 2)], "my", { my: 2 }), true);
  assert.equal(isSystemDone(null, "my"), false);
});

test("journeyStatus marks done/next/todo and completes when all done", () => {
  const j = onboardingJourney({ role: "student", enabledSystems: ["nordbank", "skat"], liveSystems: ["nordbank", "skat"] });
  const s1 = journeyStatus(j, [started("my")]);
  assert.deepEqual(s1.steps.map((s) => s.state), ["next", "todo", "todo"]);
  assert.equal(s1.next?.slug, "my");
  assert.equal(s1.done, false);
  const s2 = journeyStatus(j, [done("my"), done("skat")]);
  assert.deepEqual(s2.steps.map((s) => s.state), ["done", "next", "done"]);
  assert.equal(s2.completed, 2);
  const s3 = journeyStatus(j, [done("my"), done("nordbank"), done("skat")]);
  assert.equal(s3.done, true);
  assert.equal(s3.next, null);
});

test("nextSystemAfter follows order, picks up gaps, ends in My Simulant", () => {
  const j = onboardingJourney({ role: "student", enabledSystems: ["nordbank", "skat", "task"], liveSystems: ["nordbank", "skat", "task"] });
  assert.equal(nextSystemAfter(j, "my", [])?.slug, "task");
  assert.equal(nextSystemAfter(j, "task", [done("my")])?.slug, "nordbank");
  assert.equal(nextSystemAfter(j, "nordbank", [done("my"), done("task"), done("skat")])?.slug, "my");
  // My is not done yet: after the last system, go back to My.
  assert.equal(nextSystemAfter(j, "skat", [done("task"), done("nordbank")])?.slug, "my");
  // Gap earlier in the journey (task enabled later).
  assert.equal(nextSystemAfter(j, "skat", [done("my"), done("nordbank")])?.slug, "task");
  // Everything done, standing in My: the journey is over.
  assert.equal(nextSystemAfter(j, "my", [done("task"), done("nordbank"), done("skat")]), null);
});

test("isValidSystemSlug rejects odd input", () => {
  for (const bad of ["", "A", "../x", "a b", "x".repeat(41), 3, null]) assert.equal(isValidSystemSlug(bad), false);
  assert.equal(isValidSystemSlug("simulishop"), true);
});

test("buildForcedTour: no skip, keyboard blocked, final Næste step", () => {
  const next = JOURNEY_SYSTEMS.find((s) => s.slug === "nordbank")!;
  const t = buildForcedTour({ tour: "my", next, steps: [{ title: "A", content: "a", selector: "#a" }, { title: "B", content: "b" }] });
  assert.equal(t.steps.length, 3);
  for (const s of t.steps) {
    assert.equal(s.showSkip, false);
    assert.equal(s.blockKeyboardControl, true);
    assert.equal(s.showControls, true);
    assert.ok(!("nextRoute" in s) && !("prevRoute" in s));
  }
  const last = t.steps.at(-1)!;
  assert.equal(last.title, "Næste: Nordbank");
  assert.equal(last.forced.kind, "next");
  assert.equal(last.forced.next?.slug, "nordbank");
  assert.equal(last.selector, undefined);
  const end = buildForcedTour({ tour: "my", next: null, steps: [] });
  assert.equal(end.steps[0].title, "Rundturen er færdig");
});

test("resolveMissingTargets centres steps whose target is missing or invalid", () => {
  const t = buildForcedTour({ tour: "x", next: null, steps: [
    { title: "A", content: "a", selector: "#here" },
    { title: "B", content: "b", selector: "#gone" },
    { title: "C", content: "c", selector: "[[bad" },
  ] });
  const r = resolveMissingTargets(t, (sel) => {
    if (sel === "[[bad") throw new Error("SyntaxError");
    return sel === "#here";
  });
  assert.equal(r.steps[0].selector, "#here");
  assert.equal(r.steps[1].selector, undefined);
  assert.equal(r.steps[2].selector, undefined);
  assert.equal(r.steps[1].blockKeyboardControl, true);
  assert.equal(t.steps[1].selector, "#gone", "input is not mutated");
});

test("forcedTourHandlers saves only on complete, retries, then navigates", async () => {
  const next = JOURNEY_HOME;
  let calls = 0;
  const visited: string[] = [];
  const h = forcedTourHandlers({
    tour: "nordbank",
    next,
    attempts: 3,
    onCompleted: async () => { calls++; if (calls < 2) throw new Error("blip"); },
    navigate: (url) => visited.push(url),
  });
  await h.onSkip(1, "nordbank");
  assert.equal(calls, 0);
  await h.onComplete("other-tour");
  assert.equal(calls, 0);
  await h.onComplete("nordbank");
  assert.equal(calls, 2);
  assert.deepEqual(visited, [JOURNEY_HOME.url]);
  assert.equal(FORCED_TOUR_PROVIDER_PROPS.clickThroughOverlay, false);
});

test("forcedCardModel offers close (never skip) and labels the final button", () => {
  const nordbank = JOURNEY_SYSTEMS.find((s) => s.slug === "nordbank")!;
  const m1 = forcedCardModel({ step: { forced: { kind: "step", next: null } }, currentStep: 0, totalSteps: 3 });
  assert.deepEqual([m1.progressLabel, m1.canGoBack, m1.isLast, m1.primaryLabel, m1.showSkip, m1.showClose, m1.closeLabel], ["Trin 1 af 3", false, false, "Næste", false, true, "Luk – fortsæt senere"]);
  assert.equal(forcedCardModel({ step: { forced: { kind: "next", next: nordbank } }, currentStep: 2, totalSteps: 3 }).primaryLabel, "Fortsæt til Nordbank");
  assert.equal(forcedCardModel({ step: { forced: { kind: "next", next: JOURNEY_HOME } }, currentStep: 2, totalSteps: 3 }).primaryLabel, "Tilbage til My Simulant");
  assert.equal(forcedCardModel({ step: { forced: { kind: "next", next: null } }, currentStep: 2, totalSteps: 3 }).primaryLabel, "Afslut rundturen");
});

test("close: onSkip records closed (never completed), swallows errors, ignores other tours", async () => {
  const closed: number[] = [];
  let completed = 0;
  const h = forcedTourHandlers({
    tour: "console",
    next: null,
    onCompleted: async () => { completed++; },
    onClosed: async (step) => { closed.push(step); if (step === 9) throw new Error("db down"); },
  });
  await h.onSkip(2, "console");
  await h.onSkip(3, "other");
  await h.onSkip(9, "console");
  assert.deepEqual(closed, [2, 9]);
  assert.equal(completed, 0);
});

test("auto-start: again next session until completed; not again in the same session after close", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(wasTourClosedThisSession(storage, "my"), false);
  assert.equal(shouldAutoStartTour({ done: false, closedThisSession: false }), true);
  rememberTourClosed(storage, "my");
  assert.equal(wasTourClosedThisSession(storage, "my"), true);
  assert.equal(wasTourClosedThisSession(storage, "console"), false);
  assert.equal(shouldAutoStartTour({ done: false, closedThisSession: wasTourClosedThisSession(storage, "my") }), false);
  // Ny session = tom sessionStorage.
  assert.equal(shouldAutoStartTour({ done: false, closedThisSession: wasTourClosedThisSession(new Map() as never, "my") }), true);
  assert.equal(shouldAutoStartTour({ done: true, closedThisSession: false }), false);
  assert.equal(shouldAutoStartTour({ done: false, available: false, closedThisSession: false }), false);
  const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  rememberTourClosed(broken, "my");
  assert.equal(wasTourClosedThisSession(broken, "my"), false);
  assert.equal(wasTourClosedThisSession(null, "my"), false);
});

test("Simulishop follows Forhandler and Nordbank in a student's journey", () => {
  const j = onboardingJourney({ role: "student", enabledSystems: ["virk", "nordbank", "forhandler", "pos"] }).map((s) => s.slug);
  assert.deepEqual(j, ["my", "virk", "nordbank", "forhandler", "simulishop", "pos", "insights"]);
  assert.equal(onboardingJourney({ role: "student", enabledSystems: ["nordbank"] }).some((s) => s.slug === "simulishop"), false);
});

test("English: card labels, close labels and Next title come from the English set", () => {
  const nordbank = JOURNEY_SYSTEMS.find((s) => s.slug === "nordbank")!;
  const m = forcedCardModel({ step: { forced: { kind: "step", next: null } }, currentStep: 0, totalSteps: 3, locale: "en" });
  assert.deepEqual([m.progressLabel, m.primaryLabel, m.closeLabel], ["Step 1 of 3", "Next", "Close – continue later"]);
  assert.equal(forcedCardModel({ step: { forced: { kind: "next", next: nordbank } }, currentStep: 2, totalSteps: 3, locale: "en" }).primaryLabel, "Continue to Nordbank");
  assert.equal(forcedCardModel({ step: { forced: { kind: "next", next: JOURNEY_HOME } }, currentStep: 2, totalSteps: 3, locale: "en" }).primaryLabel, "Back to My Simulant");
  assert.equal(forcedCardModel({ step: { forced: { kind: "next", next: null } }, currentStep: 2, totalSteps: 3, locale: "en" }).primaryLabel, "Finish the tour");
  const tour = buildForcedTour({ tour: "t", steps: [{ title: "a", content: "b" }], next: nordbank, locale: "en" });
  assert.equal(tour.steps.at(-1)!.title, "Next: Nordbank");
  // Ukendt sprog = dansk.
  assert.equal(forcedCardModel({ step: undefined, currentStep: 0, totalSteps: 2, locale: "de" }).primaryLabel, "Næste");
});

test("English and Danish label sets have the same keys; system names exist in both languages", () => {
  assert.deepEqual(Object.keys(FORCED_TOUR_LABELS_EN).sort(), Object.keys(FORCED_TOUR_LABELS_DA).sort());
  assert.deepEqual(Object.keys(FORCED_CARD_LABELS_EN).sort(), Object.keys(FORCED_CARD_LABELS_DA).sort());
  for (const s of JOURNEY_SYSTEMS) {
    assert.ok(journeySystemName(s.slug, "da").length > 0);
    assert.ok(journeySystemName(s.slug, "en").length > 0);
    assert.equal(localizeJourneySystem(s, "en").url, s.url);
  }
  assert.equal(journeySystemName("docs", "en"), "Manual");
  assert.equal(localizeJourneySystem(null, "en"), null);
});
