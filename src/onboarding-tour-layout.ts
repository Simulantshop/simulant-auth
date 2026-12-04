// Placering af rundturens kort (ren logik, ingen DOM/React; testet). Bruges af `TourCardFrame`
// i `@simulant/auth/onboarding-tour-card`, men kan også bruges direkte.
//
// Regler (ejeren, 4/12-2026):
//   - Målet forbliver fremhævet på alle skærme. Et trin vises kun centreret uden mål, når målet
//     ikke findes eller er skjult (og der ikke er en menuknap at pege på).
//   - Telefon (< 640 px): kortet er et ark i bunden, eller i toppen når målet står i nederste
//     halvdel og ikke kan rulles op. Arket dækker aldrig målet; siden rulles, så målet står frit.
//   - Tablet/computer: kortet står ved siden af målet, hvis der er plads; ellers lægges det i
//     toppen eller bunden af skærmen væk fra målet (aldrig uden for skærmen).
//   - Ligger målet i en sammenklappet mobilmenu, peger trinnet på menuknappen med en note.

export type TourSide =
  | "top" | "bottom" | "left" | "right"
  | "top-left" | "top-right" | "bottom-left" | "bottom-right"
  | "left-top" | "left-bottom" | "right-top" | "right-bottom";

export interface TourRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TourSize {
  width: number;
  height: number;
}

/** Under denne bredde er kortet et ark (telefon). */
export const TOUR_SHEET_BREAKPOINT = 640;
/** Samme grænse som media query (til matchMedia). */
export const TOUR_SHEET_QUERY = `(max-width: ${TOUR_SHEET_BREAKPOINT - 1}px)`;
/** Arket fylder højst denne andel af skærmhøjden. */
export const TOUR_SHEET_MAX_SHARE = 0.55;
/** Afstand mellem mål og kort / kant. */
export const TOUR_GAP = 14;
export const TOUR_EDGE = 12;

export function isSheetViewport(viewport: TourSize): boolean {
  return viewport.width < TOUR_SHEET_BREAKPOINT;
}

/** Arkets højeste højde i px på en given skærm. */
export function sheetMaxHeight(viewport: TourSize): number {
  return Math.max(200, Math.round(viewport.height * TOUR_SHEET_MAX_SHARE));
}

export interface SheetPlan {
  edge: "top" | "bottom";
  /** Ønsket lodret rulning (positiv = ned); 0 = rul ikke. */
  scrollBy: number;
}

/**
 * Ark på telefon: hvilken kant og hvor meget siden skal rulles, så målet står frit af arket.
 * `target` er målet i skærmkoordinater (getBoundingClientRect), `fixed` = målet ligger i et
 * fast/klæbende element (kan ikke rulles). `topInset` = højden af en fast header i toppen.
 * `scrollRoom` = hvor langt der kan rulles op/ned fra nuværende position.
 */
export function planSheet(input: {
  target: TourRect | null;
  viewport: TourSize;
  sheetHeight: number;
  fixed?: boolean;
  topInset?: number;
  scrollRoom?: { up: number; down: number };
}): SheetPlan {
  const { target, viewport } = input;
  if (!target) return { edge: "bottom", scrollBy: 0 };
  const vh = viewport.height;
  const sheet = Math.min(input.sheetHeight, sheetMaxHeight(viewport));
  const inset = Math.max(0, input.topInset ?? 0);
  const center = target.top + target.height / 2;
  if (input.fixed) return { edge: center > vh / 2 ? "top" : "bottom", scrollBy: 0 };

  const room = input.scrollRoom ?? { up: Infinity, down: Infinity };
  const clampScroll = (delta: number) => Math.max(-room.up, Math.min(room.down, delta));
  /** Rulning, der lægger målet i området [from, to] (centreret, ellers toppen først). */
  const desire = (from: number, to: number) => {
    const free = to - from - 2 * TOUR_GAP;
    const wantedTop = target.height <= free ? from + TOUR_GAP + (free - target.height) / 2 : from + TOUR_GAP;
    return clampScroll(Math.round(target.top - wantedTop));
  };
  const fitsIn = (from: number, to: number, delta: number) => {
    const top = target.top - delta;
    return top >= from - 1 && top + target.height <= to + 1;
  };
  // Allerede frit af et ark i bunden: rul ikke.
  if (fitsIn(inset, vh - sheet, 0)) return { edge: "bottom", scrollBy: 0 };
  // Rul målet op over et ark i bunden.
  const down = desire(inset, vh - sheet);
  if (fitsIn(inset, vh - sheet, down)) return { edge: "bottom", scrollBy: down };
  // Kan ikke komme højt nok op (bunden af siden): arket i toppen, målet under det.
  if (fitsIn(Math.max(inset, sheet), vh, 0)) return { edge: "top", scrollBy: 0 };
  const up = desire(Math.max(inset, sheet), vh);
  if (fitsIn(Math.max(inset, sheet), vh, up)) return { edge: "top", scrollBy: up };
  // Målet er højere end det frie område: vis toppen af det over et ark i bunden.
  return { edge: "bottom", scrollBy: down };
}

export interface FloatPlacement {
  /** "dock-top"/"dock-bottom" = ingen plads ved siden af målet; kortet ligger i skærmens kant. */
  side: TourSide | "center" | "dock-top" | "dock-bottom";
  left: number;
  top: number;
  /** Højeste højde kortet må have her (ellers ruller det indvendigt). */
  maxHeight: number;
}

const FALLBACK: TourSide[] = ["right", "left", "bottom", "top"];

function baseSide(side: TourSide): "top" | "bottom" | "left" | "right" {
  return side.split("-")[0] as "top" | "bottom" | "left" | "right";
}

/**
 * Kort ved siden af målet (tablet/computer). Foretrukken side først; passer ingen side,
 * lægges kortet i toppen eller bunden af skærmen væk fra målet. Altid inden for skærmen.
 */
export function placeFloatingCard(input: {
  target: TourRect | null;
  card: TourSize;
  viewport: TourSize;
  preferred?: TourSide;
}): FloatPlacement {
  const { target, card, viewport } = input;
  const vw = viewport.width;
  const vh = viewport.height;
  const maxH = vh - 2 * TOUR_EDGE;
  const w = Math.min(card.width, vw - 2 * TOUR_EDGE);
  const h = Math.min(card.height, maxH);
  const clampX = (x: number) => Math.min(Math.max(TOUR_EDGE, x), vw - TOUR_EDGE - w);
  const clampY = (y: number) => Math.min(Math.max(TOUR_EDGE, y), vh - TOUR_EDGE - h);
  if (!target) return { side: "center", left: Math.round((vw - w) / 2), top: Math.round((vh - h) / 2), maxHeight: maxH };

  const t = { left: target.left, top: target.top, right: target.left + target.width, bottom: target.top + target.height };
  const cx = (t.left + t.right) / 2;
  const cy = (t.top + t.bottom) / 2;
  const tryside = (side: TourSide): FloatPlacement | null => {
    const base = baseSide(side);
    if (base === "right" || base === "left") {
      const left = base === "right" ? t.right + TOUR_GAP : t.left - TOUR_GAP - w;
      if (left < TOUR_EDGE || left + w > vw - TOUR_EDGE) return null;
      const top = clampY(cy - h / 2);
      return { side, left: Math.round(left), top: Math.round(top), maxHeight: maxH };
    }
    const top = base === "bottom" ? t.bottom + TOUR_GAP : t.top - TOUR_GAP - h;
    if (top < TOUR_EDGE || top + h > vh - TOUR_EDGE) return null;
    const align = side.split("-")[1];
    const left = clampX(align === "left" ? t.left : align === "right" ? t.right - w : cx - w / 2);
    return { side, left: Math.round(left), top: Math.round(top), maxHeight: maxH };
  };
  const order = input.preferred ? [input.preferred, ...FALLBACK.filter((s) => s !== baseSide(input.preferred!))] : FALLBACK;
  for (const side of order) {
    const hit = tryside(side);
    if (hit) return hit;
  }
  // Ingen plads ved siden af: læg kortet i den kant af skærmen, der har mest plads.
  const above = t.top - TOUR_GAP - TOUR_EDGE;
  const below = vh - t.bottom - TOUR_GAP - TOUR_EDGE;
  const left = Math.round(clampX(cx - w / 2));
  if (below >= above) {
    const room = Math.max(160, below);
    const height = Math.min(h, room);
    return { side: "dock-bottom", left, top: Math.round(vh - TOUR_EDGE - height), maxHeight: room };
  }
  const room = Math.max(160, above);
  return { side: "dock-top", left, top: TOUR_EDGE, maxHeight: room };
}

/**
 * Rulning (tablet/computer), så målet er helt synligt: 0 når det allerede er det, ellers så
 * målet står centreret (eller med toppen øverst, hvis det er højere end skærmen).
 */
export function floatScrollBy(input: {
  target: TourRect | null;
  viewport: TourSize;
  fixed?: boolean;
  topInset?: number;
}): number {
  const { target, viewport } = input;
  if (!target || input.fixed) return 0;
  const inset = Math.max(0, input.topInset ?? 0);
  const top = inset + TOUR_EDGE;
  const bottom = viewport.height - TOUR_EDGE;
  if (target.top >= top && target.top + target.height <= bottom) return 0;
  const free = bottom - top;
  if (target.height >= free) return Math.round(target.top - top);
  return Math.round(target.top - (top + (free - target.height) / 2));
}

/** Er et mål synligt nok til at blive fremhævet? (skjulte/sammenklappede elementer tæller ikke) */
export function isUsableRect(rect: TourRect | null | undefined): boolean {
  return !!rect && rect.width >= 4 && rect.height >= 4;
}

/**
 * Vælger trinnets mål: selektoren hvis den er synlig; ellers menuknappen (ligger målet i en
 * sammenklappet mobilmenu); ellers intet (centreret trin). `viaMenu` = kortet skal vise en note.
 */
export function chooseTourTarget(input: {
  selector?: string;
  menuToggle?: string;
  isVisible: (selector: string) => boolean;
}): { selector?: string; viaMenu: boolean } {
  const safe = (sel: string | undefined) => {
    if (!sel) return false;
    try {
      return input.isVisible(sel);
    } catch {
      return false;
    }
  };
  if (safe(input.selector)) return { selector: input.selector, viaMenu: false };
  if (input.selector && safe(input.menuToggle)) return { selector: input.menuToggle, viaMenu: true };
  return { viaMenu: false };
}

/**
 * Ét trins mål lige nu: uændret, når målet er synligt; flyttet til menuknappen med
 * `menuNote: true` (side "bottom"), når målet ligger i en sammenklappet mobilmenu; ellers uden
 * selector (centreret). Bruges af `resolveTourTargets` og pr. trin af `useTourRoutes`.
 */
export function resolveStepTarget<S extends { selector?: string }>(
  step: S,
  opts: { isVisible: (selector: string) => boolean; menuToggle?: string },
): S & { menuNote?: boolean } {
  if (!step.selector) return step;
  const pick = chooseTourTarget({ selector: step.selector, menuToggle: opts.menuToggle, isVisible: opts.isVisible });
  if (pick.selector && !pick.viaMenu) return step;
  const { selector: _old, ...rest } = step as S & { side?: unknown };
  if (pick.selector) return { ...rest, selector: pick.selector, side: "bottom", menuNote: true } as S & { menuNote?: boolean };
  return rest as S;
}

/**
 * Som `resolveMissingTargets`, men et skjult mål flyttes til menuknappen (når den er synlig) i
 * stedet for at blive fjernet. Trinnet får `menuNote: true`, så kortet kan sige, hvad menuen har.
 * Kald lige før `startNextStep`. Rundture med `route` på trinene: brug `useTourRoutes`, som
 * afgør målet pr. trin, når siden er skiftet (målene på andre sider findes ikke ved start).
 */
export function resolveTourTargets<T extends { steps: readonly { selector?: string }[] }>(
  tour: T,
  opts: { isVisible: (selector: string) => boolean; menuToggle?: string },
): T {
  const steps = tour.steps.map((step) => resolveStepTarget(step, opts));
  return { ...tour, steps } as T;
}

export const TOUR_MENU_NOTE_DA = "På en lille skærm ligger det i menuen. Tryk på menuknappen for at finde det.";
export const TOUR_MENU_NOTE_EN = "On a small screen this is in the menu. Tap the menu button to find it.";
