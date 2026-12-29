// Fælles opsætning af obligatoriske rundture med nextstepjs (2.2.x). Ren logik uden React og uden
// import af nextstepjs, så pakken ikke får nye afhængigheder; typerne er strukturelt
// kompatible med nextstepjs' `Step`/`Tour`/`CardComponentProps` (`@simulant/auth/onboarding-tour`).
//
// Regler (ejeren, 4/12-2026):
//   - Rundturen må lukkes med "Luk – fortsæt senere" (på brugerens eget ansvar). Lukning gemmes som
//     lukket (markSystemClosed), aldrig som gennemført.
//   - Ikke gennemført = rundturen starter automatisk igen ved næste besøg/ny session (ikke igen i
//     samme fane efter lukning, se `shouldAutoStartTour`/`rememberTourClosed`).
//   - Intet "Spring over" fra nextstepjs (showSkip: false) og ingen Esc (blockKeyboardControl;
//     nextstepjs 2.2.0 lukker ellers på Esc uden onSkip). Luk sker kun via kortets egen knap, som
//     kalder nextstepjs' skipTour → onSkip → onClosed.
//   - gennemført gemmes kun, når sidste trin er gennemført (aldrig ved start eller lukning),
//   - et trin hvis mål ikke findes, vises centreret i stedet for at hænge (ingen blindgyder),
//   - et trin kan have en `route` (sidens sti). Når trinnet bliver aktivt, og brugeren ikke står
//     på siden, åbnes den med appens router (ingen genindlæsning, rundturen bliver åben), og der
//     ventes på målet (højst TOUR_ROUTE_TIMEOUT_MS). Kommer målet ikke (tom liste, manglende
//     rettighed), vises trinnet centreret – rundturen hænger aldrig. Tilbage virker på samme måde.
//     Trin uden route og det afsluttende "Næste"-trin flytter ikke siden. nextstepjs' egne
//     nextRoute/prevRoute bruges ikke (de venter for evigt på et mål, der måske aldrig kommer);
//     styringen ligger i `useTourRoutes` (./onboarding-tour-card.tsx) og reglerne herunder
//     (planTourStep, isOnRoute, waitForTourTarget; testet),
//   - en route skal være en side, der altid findes for rollen (ingen data-afhængige stier som
//     en bestemt konto), og trin for lærere/administratorer må kun pege på sider, rollen kan åbne,
//   - sidste trin er "Næste: <system>" med link til næste system i rejsen (eller My Simulant).
//
// Brug i en app med sideskift (skitse, se også useTourRoutes i ./onboarding-tour-card.tsx):
//   const tour = buildForcedTour({ tour: "nordbank", steps: [{ title, content, route: "/laan", selector: '[data-tour="loans-list"]' }, …], next });
//   const nextstep = useNextStep(); const router = useRouter();
//   const routed = useTourRoutes({ tour, nextstep, navigate: (url) => router.push(url), card: MyCard });
//   <NextStep steps={routed.tours} cardComponent={routed.card} …/>;  routed.start() i stedet for startNextStep.
//
// Brug i en app uden sideskift (skitse):
//   const tour = buildForcedTour({ tour: "nordbank", steps, next });
//   if (shouldAutoStartTour({ done, closedThisSession: wasTourClosedThisSession(sessionStorage, "nordbank") })) startNextStep("nordbank");
//   <NextStep steps={[resolveMissingTargets(tour, sel => !!document.querySelector(sel))]}
//     cardComponent={MyCard} {...FORCED_TOUR_PROVIDER_PROPS}
//     {...forcedTourHandlers({ tour: "nordbank", next, onCompleted: () => markCompleted(),
//        onClosed: () => { rememberTourClosed(sessionStorage, "nordbank"); return markClosed(); },
//        navigate: url => location.assign(url) })} />
//   MyCard bruger forcedCardModel(props) til tekster og knapper; luk-knappen (model.closeLabel) kalder skipTour.

import { showTourSaveFailed, type TourSaveFailure } from "./onboarding-tour-save-notice";
import { JOURNEY_HOME, localizeJourneySystem, type JourneyLocale, type JourneySystem } from "./onboarding";

type Side =
  | "top" | "bottom" | "left" | "right"
  | "top-left" | "top-right" | "bottom-left" | "bottom-right"
  | "left-top" | "left-bottom" | "right-top" | "right-bottom";

/** Et trin som appen beskriver det. `C` er indholdstypen (React.ReactNode i appen). */
export interface ForcedStepInput<C = unknown> {
  icon?: C | string | null;
  title: string;
  content: C;
  /** CSS-selektor for det element, der skal fremhæves. Udelades = centreret trin. */
  selector?: string;
  /**
   * Siden trinnet handler om (sti, evt. med query, fx "/transactions?direction=in"). Rundturen
   * åbner siden, når trinnet bliver aktivt. Udelades = siden skiftes ikke.
   */
  route?: string;
  side?: Side;
  pointerPadding?: number;
  pointerRadius?: number;
  viewportID?: string;
}

export interface ForcedStepMeta {
  /** "step" = almindeligt trin, "next" = afsluttende trin med link videre. */
  kind: "step" | "next";
  /** Næste system (kun på det afsluttende trin; null = rejsen er slut). */
  next: JourneySystem | null;
}

/** Trin som nextstepjs får det. Ekstra felt `forced` sendes uændret videre til kortet. */
export interface ForcedStep<C = unknown> {
  icon: C | string | null;
  title: string;
  content: C | string;
  selector?: string;
  /** Siden trinnet handler om (se ForcedStepInput.route). Ikke nextstepjs' nextRoute. */
  route?: string;
  side?: Side;
  showControls: true;
  showSkip: false;
  blockKeyboardControl: true;
  pointerPadding?: number;
  pointerRadius?: number;
  viewportID?: string;
  forced: ForcedStepMeta;
}

export interface ForcedTour<C = unknown> {
  tour: string;
  steps: ForcedStep<C>[];
}

export interface ForcedTourLabels {
  /** Titel på sidste trin, når der er et næste system. */
  nextTitle: (system: JourneySystem) => string;
  /** Tekst på sidste trin, når der er et næste system. */
  nextBody: (system: JourneySystem) => string;
  /** Titel og tekst, når rejsen er slut. */
  doneTitle: string;
  doneBody: string;
  /** Knappen der lukker rundturen uden at gennemføre den. */
  close: string;
  /** Kort forklaring ved luk-knappen (fx som title/tooltip). */
  closeHint: string;
}

export const FORCED_TOUR_LABELS_DA: ForcedTourLabels = {
  nextTitle: (s) => `Næste: ${s.name}`,
  nextBody: (s) =>
    s.slug === JOURNEY_HOME.slug
      ? "Rundturen her er færdig. Gå tilbage til My Simulant for at se, hvilke systemer der mangler."
      : `Rundturen her er færdig. Næste system i din rundtur er ${s.name}.`,
  doneTitle: "Rundturen er færdig",
  doneBody: "Du har været igennem alle dine systemer. Du kan altid se rundturen igen fra brugermenuen.",
  close: "Luk – fortsæt senere",
  closeHint: "Rundturen er ikke gennemført. Den starter igen næste gang, du åbner systemet.",
};

export const FORCED_TOUR_LABELS_EN: ForcedTourLabels = {
  nextTitle: (s) => `Next: ${localizeJourneySystem(s, "en").name}`,
  nextBody: (s) =>
    s.slug === JOURNEY_HOME.slug
      ? "This tour is complete. Go back to My Simulant to see which systems are left."
      : `This tour is complete. The next system in your tour is ${localizeJourneySystem(s, "en").name}.`,
  doneTitle: "The tour is complete",
  doneBody: "You have been through all your systems. You can always see the tour again from the user menu.",
  close: "Close – continue later",
  closeHint: "The tour is not completed. It starts again the next time you open the system.",
};

/** Rundturens fælles tekster på det valgte sprog (alt andet end "en" = dansk). */
export function forcedTourLabels(locale: JourneyLocale | string | null | undefined): ForcedTourLabels {
  return locale === "en" ? FORCED_TOUR_LABELS_EN : FORCED_TOUR_LABELS_DA;
}

/** Tekster på kortets knapper og fremdrift. */
export interface ForcedCardLabels {
  next: string;
  back: string;
  finish: string;
  /** "Fortsæt til <system>". */
  continueTo: (system: JourneySystem) => string;
  backToMy: string;
  /** "Trin 2 af 5". */
  progress: (step: number, total: number) => string;
}

export const FORCED_CARD_LABELS_DA: ForcedCardLabels = {
  next: "Næste",
  back: "Tilbage",
  finish: "Afslut rundturen",
  continueTo: (s) => `Fortsæt til ${s.name}`,
  backToMy: "Tilbage til My Simulant",
  progress: (step, total) => `Trin ${step} af ${total}`,
};

export const FORCED_CARD_LABELS_EN: ForcedCardLabels = {
  next: "Next",
  back: "Back",
  finish: "Finish the tour",
  continueTo: (s) => `Continue to ${localizeJourneySystem(s, "en").name}`,
  backToMy: "Back to My Simulant",
  progress: (step, total) => `Step ${step} of ${total}`,
};

/** Kortets tekster på det valgte sprog (alt andet end "en" = dansk). */
export function forcedCardLabels(locale: JourneyLocale | string | null | undefined): ForcedCardLabels {
  return locale === "en" ? FORCED_CARD_LABELS_EN : FORCED_CARD_LABELS_DA;
}

/** Bygger en tvungen rundtur: tvungne flag på alle trin + afsluttende "Næste"-trin. */
export function buildForcedTour<C>(opts: {
  tour: string;
  steps: readonly ForcedStepInput<C>[];
  /** Næste system i rejsen (fx `nextSystemAfter(...)`), null når rejsen er slut. */
  next: JourneySystem | null;
  labels?: ForcedTourLabels;
  /** Sprog for de fælles tekster, når `labels` udelades (standard dansk). */
  locale?: JourneyLocale | string | null;
  /** Indhold på det afsluttende trin; standard er en kort tekst. */
  nextContent?: (next: JourneySystem | null, body: string) => C;
}): ForcedTour<C> {
  const labels = opts.labels ?? forcedTourLabels(opts.locale);
  const steps: ForcedStep<C>[] = opts.steps.map((s) => ({
    icon: s.icon ?? null,
    title: s.title,
    content: s.content,
    ...(s.selector ? { selector: s.selector } : {}),
    ...(s.route ? { route: s.route } : {}),
    ...(s.side ? { side: s.side } : {}),
    ...(s.pointerPadding !== undefined ? { pointerPadding: s.pointerPadding } : {}),
    ...(s.pointerRadius !== undefined ? { pointerRadius: s.pointerRadius } : {}),
    ...(s.viewportID ? { viewportID: s.viewportID } : {}),
    showControls: true,
    showSkip: false,
    blockKeyboardControl: true,
    forced: { kind: "step", next: null },
  }));
  const title = opts.next ? labels.nextTitle(opts.next) : labels.doneTitle;
  const body = opts.next ? labels.nextBody(opts.next) : labels.doneBody;
  steps.push({
    icon: null,
    title,
    content: opts.nextContent ? opts.nextContent(opts.next, body) : body,
    showControls: true,
    showSkip: false,
    blockKeyboardControl: true,
    forced: { kind: "next", next: opts.next },
  });
  return { tour: opts.tour, steps };
}

/**
 * Fjerner selektorer, hvis mål ikke findes lige nu, så trinnet vises centreret i stedet for at
 * hænge på et forældet mål. Kald lige før `startNextStep` (og igen, hvis siden ændrer sig).
 * `exists` er fx `(sel) => !!document.querySelector(sel)`; ugyldige selektorer tæller som manglende.
 */
export function resolveMissingTargets<T extends { steps: readonly { selector?: string }[] }>(
  tour: T,
  exists: (selector: string) => boolean,
): T {
  const steps = tour.steps.map((step) => {
    if (!step.selector) return step;
    let found = false;
    try {
      found = exists(step.selector);
    } catch {
      found = false;
    }
    if (found) return step;
    const { selector: _missing, ...rest } = step;
    return rest;
  });
  return { ...tour, steps } as T;
}

/** Faste props til <NextStep>, så overlayet ikke kan klikkes væk og konsollen holdes ren. */
export const FORCED_TOUR_PROVIDER_PROPS = {
  clickThroughOverlay: false,
  disableConsoleLogs: true,
  displayArrow: true,
} as const;

/**
 * onComplete/onSkip til <NextStep>. Gennemført gemmes kun via onComplete (sidste trin), derefter
 * sendes brugeren videre til næste system. Kan det ikke gemmes, sendes brugeren ikke videre af sig
 * selv: `onSaveFailed` (standard: en besked i siden med "Prøv igen" og "Fortsæt uden at gemme"). onSkip (kortets "Luk – fortsæt senere" → skipTour)
 * kalder onClosed, som gemmer lukket – aldrig gennemført. Fejl ved lukning sluges, så de aldrig
 * blokerer appen.
 */
export function forcedTourHandlers(opts: {
  tour: string;
  next: JourneySystem | null;
  /** Gemmer gennemført på serveren (fx server action, der kalder markSystemCompleted). */
  onCompleted: () => Promise<unknown>;
  /** Rundturen er lukket uden at være gennemført (fx rememberTourClosed + markSystemClosed). */
  onClosed?: (step: number) => Promise<unknown> | unknown;
  /** Navigation til næste system; udelades = bliv på siden. */
  navigate?: (url: string) => void;
  /** Antal forsøg på at gemme (standard 3). */
  attempts?: number;
  /** Ventetid før andet forsøg i ms; fordobles for hvert forsøg (standard 400). */
  retryDelayMs?: number;
  /** Alle forsøg fejlede. Udeladt = fælles besked i siden (showTourSaveFailed). */
  onSaveFailed?: (failure: TourSaveFailure) => void;
  /** Sprog for den fælles besked (udeladt = sidens lang). */
  locale?: JourneyLocale | string | null;
}): {
  onComplete: (tourName: string | null) => Promise<void>;
  onSkip: (step: number, tourName: string | null) => Promise<void>;
} {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const retryDelayMs = opts.retryDelayMs ?? 400;
  const leaves = !!(opts.next && opts.navigate);
  const goOn = () => {
    if (opts.next && opts.navigate) opts.navigate(opts.next.url);
  };
  const save = async (): Promise<boolean> => {
    for (let i = 0; i < attempts; i++) {
      if (i > 0 && retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * 2 ** (i - 1)));
      try {
        await opts.onCompleted();
        return true;
      } catch (err) {
        if (i === attempts - 1) console.error("[onboarding] Kunne ikke gemme gennemført rundtur:", err);
      }
    }
    return false;
  };
  const saveAndGoOn = async (): Promise<boolean> => {
    const saved = await save();
    if (saved) goOn();
    return saved;
  };
  return {
    async onComplete(tourName) {
      if (tourName !== opts.tour) return;
      if (await saveAndGoOn()) return;
      (opts.onSaveFailed ?? showTourSaveFailed)({ retry: saveAndGoOn, skip: goOn, leaves, locale: opts.locale });
    },
    async onSkip(step, tourName) {
      if (tourName !== opts.tour || !opts.onClosed) return;
      try {
        await opts.onClosed(step);
      } catch (err) {
        console.error("[onboarding] Kunne ikke gemme lukket rundtur:", err);
      }
    },
  };
}

/** Nøglen i sessionStorage, der husker, at rundturen er lukket i denne fane/session. */
export function tourClosedSessionKey(system: string): string {
  return `simulant-tour-closed:${system}`;
}

type SessionLike = Pick<Storage, "getItem" | "setItem"> | null | undefined;

/** Husk at rundturen er lukket i denne session (så den ikke starter igen ved næste sideskift). */
export function rememberTourClosed(storage: SessionLike, system: string): void {
  try {
    storage?.setItem(tourClosedSessionKey(system), String(Date.now()));
  } catch {
    // Privat tilstand o.l.: så starter rundturen bare igen ved næste sidevisning.
  }
}

/** Er rundturen lukket tidligere i denne session? */
export function wasTourClosedThisSession(storage: SessionLike, system: string): boolean {
  try {
    return !!storage?.getItem(tourClosedSessionKey(system));
  } catch {
    return false;
  }
}

/**
 * Skal rundturen starte automatisk? Kun når den ikke er gennemført, fremdriften kunne læses, og
 * den ikke er lukket tidligere i samme session. Næste besøg (ny session) starter den igen.
 */
export function shouldAutoStartTour(input: {
  /** Rundturen er gennemført (isSystemDone). */
  done: boolean;
  /** Fremdriften kunne læses (getOnboarding gav ikke null). Ellers tvinges intet. */
  available?: boolean;
  /** wasTourClosedThisSession(...) */
  closedThisSession: boolean;
}): boolean {
  if (input.available === false) return false;
  return !input.done && !input.closedThisSession;
}

export interface ForcedCardModel {
  /** "Trin 2 af 5". */
  progressLabel: string;
  /** 0–1 til en fremdriftsbjælke. */
  progress: number;
  canGoBack: boolean;
  isLast: boolean;
  /** Tekst på hovedknappen. */
  primaryLabel: string;
  /** Kortet viser aldrig nextstepjs' "Spring over". */
  showSkip: false;
  /** Kortet viser "Luk – fortsæt senere" (kalder skipTour). */
  showClose: true;
  closeLabel: string;
  closeHint: string;
}

/** Tekster og tilstand til et tvunget kort (appens cardComponent). */
export function forcedCardModel(props: {
  step: { forced?: ForcedStepMeta } | undefined;
  currentStep: number;
  totalSteps: number;
  labels?: Pick<ForcedTourLabels, "close" | "closeHint">;
  /** Sprog for knapper og fremdrift (standard dansk). `labels` vinder for luk-knappen. */
  locale?: JourneyLocale | string | null;
}): ForcedCardModel {
  const labels = props.labels ?? forcedTourLabels(props.locale);
  const card = forcedCardLabels(props.locale);
  const total = Math.max(1, props.totalSteps);
  const index = Math.min(Math.max(0, props.currentStep), total - 1);
  const isLast = index === total - 1;
  const meta = props.step?.forced;
  let primaryLabel = card.next;
  if (isLast) {
    if (meta?.kind === "next" && meta.next) {
      primaryLabel = meta.next.slug === JOURNEY_HOME.slug ? card.backToMy : card.continueTo(meta.next);
    } else {
      primaryLabel = card.finish;
    }
  }
  return {
    progressLabel: card.progress(index + 1, total),
    progress: (index + 1) / total,
    canGoBack: index > 0,
    isLast,
    primaryLabel,
    showSkip: false,
    showClose: true,
    closeLabel: labels.close,
    closeHint: labels.closeHint,
  };
}

// ── Sideskift pr. trin ──────────────────────────────────────────────────────────────────────

/** Længste ventetid på et trins mål efter sideskift, før trinnet vises centreret. */
export const TOUR_ROUTE_TIMEOUT_MS = 4000;
/** Står siden stille så længe uden målet (efter sideskiftet), gives der op før tid. */
export const TOUR_ROUTE_SETTLE_MS = 1200;

/** Hvor brugeren står (window.location eller tilsvarende). */
export interface TourLocation {
  pathname: string;
  search?: string;
}

function normalizePath(path: string): string {
  const p = path || "/";
  return p.length > 1 ? p.replace(/\/+$/, "") || "/" : p;
}

/**
 * Står brugeren allerede på trinnets side? Stien skal være den samme (afsluttende "/" ignoreres),
 * og hver query-parameter i `route` skal have samme værdi i den aktuelle adresse (andre
 * parametre må gerne være der). Hash ignoreres. Ugyldig route = altid "ja" (flyt ikke siden).
 */
export function isOnRoute(location: TourLocation, route: string): boolean {
  let target: URL;
  let current: URL;
  try {
    target = new URL(route, "http://tour.invalid");
    current = new URL(`${location.pathname || "/"}${location.search ?? ""}`, "http://tour.invalid");
  } catch {
    return true;
  }
  if (target.origin !== "http://tour.invalid") return true;
  if (normalizePath(target.pathname) !== normalizePath(current.pathname)) return false;
  for (const [key, value] of target.searchParams) {
    if (current.searchParams.get(key) !== value) return false;
  }
  return true;
}

/** Er `route` en intern sti, rundturen må åbne? (ikke en anden side/protokol) */
export function isTourRoute(route: unknown): route is string {
  return typeof route === "string" && route.startsWith("/") && !route.startsWith("//");
}

export type TourStepPlan =
  /** Ingen gyldig retning (før første trin): gør ingenting. */
  | { kind: "none" }
  /** Efter sidste trin: rundturen er gennemført (nextstepjs' egen nextStep → onComplete). */
  | { kind: "complete" }
  /** Vis trin `index`; `navigate` = åbn denne side først (null = bliv på siden). */
  | { kind: "show"; index: number; navigate: string | null };

/**
 * Hvad skal der ske, når rundturen går til trin `to`? Trin uden route og det afsluttende
 * "Næste"-trin flytter ikke siden; står brugeren allerede på siden, åbnes den ikke igen.
 */
export function planTourStep(input: {
  steps: readonly { route?: string; forced?: ForcedStepMeta }[];
  to: number;
  location: TourLocation;
}): TourStepPlan {
  const { steps, to } = input;
  if (!Number.isInteger(to) || to < 0) return { kind: "none" };
  if (to >= steps.length) return { kind: "complete" };
  const step = steps[to];
  const route = step?.forced?.kind === "next" ? undefined : step?.route;
  if (!isTourRoute(route) || isOnRoute(input.location, route)) return { kind: "show", index: to, navigate: null };
  return { kind: "show", index: to, navigate: route };
}

export type TourWaitResult = "ready" | "timeout" | "settled" | "aborted";

/**
 * Venter, til `ready()` er sand (fx: brugeren står på siden, og målet er synligt), højst
 * `timeoutMs`. `subscribe` kan vække tjekket tidligere (fx en MutationObserver); ellers tjekkes
 * hvert `intervalMs`. `settled()` = giv op før tid (siden står stille uden mål). Kaster aldrig:
 * fejl i `ready`/`settled` tæller som "ikke endnu". Resultatet afgør kun, om trinnet får sit mål;
 * trinnet vises under alle omstændigheder bagefter (ingen blindgyder).
 */
export function waitForTourTarget(opts: {
  ready: () => boolean;
  settled?: () => boolean;
  timeoutMs?: number;
  intervalMs?: number;
  subscribe?: (wake: () => void) => () => void;
  signal?: AbortSignal;
  /** Til test: egne timere. */
  timers?: {
    setTimeout: (cb: () => void, ms: number) => unknown;
    clearTimeout: (id: unknown) => void;
  };
}): Promise<TourWaitResult> {
  const timers = opts.timers ?? {
    setTimeout: (cb: () => void, ms: number) => globalThis.setTimeout(cb, ms),
    clearTimeout: (id: unknown) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  };
  const timeoutMs = Math.max(0, opts.timeoutMs ?? TOUR_ROUTE_TIMEOUT_MS);
  const intervalMs = Math.max(10, opts.intervalMs ?? 100);
  const safe = (fn: (() => boolean) | undefined) => {
    if (!fn) return false;
    try {
      return !!fn();
    } catch {
      return false;
    }
  };
  return new Promise<TourWaitResult>((resolve) => {
    if (opts.signal?.aborted) return resolve("aborted");
    if (safe(opts.ready)) return resolve("ready");
    let done = false;
    let poll: unknown;
    let unsubscribe: (() => void) | undefined;
    const finish = (result: TourWaitResult) => {
      if (done) return;
      done = true;
      timers.clearTimeout(deadline);
      timers.clearTimeout(poll);
      try {
        unsubscribe?.();
      } catch {
        // ignorer
      }
      opts.signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const check = () => {
      if (done) return;
      if (safe(opts.ready)) finish("ready");
      else if (safe(opts.settled)) finish("settled");
    };
    const tick = () => {
      check();
      if (!done) poll = timers.setTimeout(tick, intervalMs);
    };
    const onAbort = () => finish("aborted");
    const deadline = timers.setTimeout(() => {
      if (safe(opts.ready)) finish("ready");
      else finish("timeout");
    }, timeoutMs);
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.subscribe) {
      try {
        unsubscribe = opts.subscribe(check);
      } catch {
        unsubscribe = undefined;
      }
    }
    poll = timers.setTimeout(tick, intervalMs);
  });
}
