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
//   - rundturen bliver på én side (nextRoute/prevRoute fjernes; nextstepjs venter ellers for
//     evigt på et mål, der måske aldrig kommer),
//   - sidste trin er "Næste: <system>" med link til næste system i rejsen (eller My Simulant).
//
// Brug i en app (skitse):
//   const tour = buildForcedTour({ tour: "nordbank", steps, next });
//   if (shouldAutoStartTour({ done, closedThisSession: wasTourClosedThisSession(sessionStorage, "nordbank") })) startNextStep("nordbank");
//   <NextStep steps={[resolveMissingTargets(tour, sel => !!document.querySelector(sel))]}
//     cardComponent={MyCard} {...FORCED_TOUR_PROVIDER_PROPS}
//     {...forcedTourHandlers({ tour: "nordbank", next, onCompleted: () => markCompleted(),
//        onClosed: () => { rememberTourClosed(sessionStorage, "nordbank"); return markClosed(); },
//        navigate: url => location.assign(url) })} />
//   MyCard bruger forcedCardModel(props) til tekster og knapper; luk-knappen (model.closeLabel) kalder skipTour.

import { JOURNEY_HOME, type JourneySystem } from "./onboarding";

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

/** Bygger en tvungen rundtur: tvungne flag på alle trin + afsluttende "Næste"-trin. */
export function buildForcedTour<C>(opts: {
  tour: string;
  steps: readonly ForcedStepInput<C>[];
  /** Næste system i rejsen (fx `nextSystemAfter(...)`), null når rejsen er slut. */
  next: JourneySystem | null;
  labels?: ForcedTourLabels;
  /** Indhold på det afsluttende trin; standard er en kort tekst. */
  nextContent?: (next: JourneySystem | null, body: string) => C;
}): ForcedTour<C> {
  const labels = opts.labels ?? FORCED_TOUR_LABELS_DA;
  const steps: ForcedStep<C>[] = opts.steps.map((s) => ({
    icon: s.icon ?? null,
    title: s.title,
    content: s.content,
    ...(s.selector ? { selector: s.selector } : {}),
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
 * sendes brugeren videre til næste system. onSkip (kortets "Luk – fortsæt senere" → skipTour)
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
}): {
  onComplete: (tourName: string | null) => Promise<void>;
  onSkip: (step: number, tourName: string | null) => Promise<void>;
} {
  const attempts = Math.max(1, opts.attempts ?? 3);
  return {
    async onComplete(tourName) {
      if (tourName !== opts.tour) return;
      for (let i = 0; i < attempts; i++) {
        try {
          await opts.onCompleted();
          break;
        } catch (err) {
          if (i === attempts - 1) console.error("[onboarding] Kunne ikke gemme gennemført rundtur:", err);
        }
      }
      if (opts.next && opts.navigate) opts.navigate(opts.next.url);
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
}): ForcedCardModel {
  const labels = props.labels ?? FORCED_TOUR_LABELS_DA;
  const total = Math.max(1, props.totalSteps);
  const index = Math.min(Math.max(0, props.currentStep), total - 1);
  const isLast = index === total - 1;
  const meta = props.step?.forced;
  let primaryLabel = "Næste";
  if (isLast) {
    if (meta?.kind === "next" && meta.next) {
      primaryLabel = meta.next.slug === JOURNEY_HOME.slug ? "Tilbage til My Simulant" : `Fortsæt til ${meta.next.name}`;
    } else {
      primaryLabel = "Afslut rundturen";
    }
  }
  return {
    progressLabel: `Trin ${index + 1} af ${total}`,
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
