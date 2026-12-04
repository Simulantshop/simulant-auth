"use client";
// Fælles ramme om rundturens kort (nextstepjs `cardComponent`). Appen beholder sit eget kort og
// pakker det ind i <TourCardFrame>; rammen placerer kortet selv (portal til body):
//   - telefon (< 640 px): ark i bunden, eller i toppen når målet står nederst; siden rulles, så
//     målet står frit og fremhævet (spotlight) over/under arket,
//   - tablet/computer: ved siden af målet, ellers i toppen/bunden af skærmen væk fra målet,
//   - centreret, når trinnet ikke har et mål.
// Regler og beregning: ./onboarding-tour-layout.ts (testet). Brug sammen med
// TOUR_FRAME_PROVIDER_PROPS på <NextStep> (rammen ruller selv og tegner ingen pil).

import * as React from "react";
import { createPortal } from "react-dom";
import {
  TOUR_MENU_NOTE_DA,
  TOUR_SHEET_QUERY,
  floatScrollBy,
  isUsableRect,
  placeFloatingCard,
  planSheet,
  sheetMaxHeight,
  type FloatPlacement,
  type TourRect,
  type TourSide,
} from "./onboarding-tour-layout";

/** Props til <NextStep> sammen med FORCED_TOUR_PROVIDER_PROPS (læg dem efter dem). */
export const TOUR_FRAME_PROVIDER_PROPS = {
  displayArrow: false,
  noInViewScroll: true,
  scrollToTop: false,
} as const;

/**
 * Er målet synligt nok til at blive fremhævet? Skjulte elementer, sammenklappede menuer og
 * skuffer uden for skærmen tæller ikke. Mål under/over skærmen tæller (rammen ruller til dem).
 */
export function isVisibleTourTarget(selector: string): boolean {
  let el: Element | null = null;
  try {
    el = document.querySelector(selector);
  } catch {
    return false;
  }
  if (!el) return false;
  const r = el.getBoundingClientRect();
  if (!isUsableRect(r)) return false;
  if (r.right <= 0 || r.left >= window.innerWidth) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
}

function isPinned(el: Element): boolean {
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    const pos = window.getComputedStyle(node).position;
    if (pos === "fixed" || pos === "sticky") return true;
  }
  return false;
}

/** Nærmeste element, der ruller lodret (ellers siden selv). */
function scrollParent(el: Element): HTMLElement {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const oy = window.getComputedStyle(node).overflowY;
    if ((oy === "auto" || oy === "scroll" || oy === "overlay") && node.scrollHeight > node.clientHeight + 1) return node;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Højden af en fast/klæbende header i toppen (som ikke indeholder målet). */
function topInset(target: Element): number {
  const vw = window.innerWidth;
  let inset = 0;
  for (const x of [vw / 2, 24, vw - 24]) {
    for (const hit of document.elementsFromPoint(x, 2)) {
      if (hit.closest("[data-tour-frame]") || hit.closest('[data-name="nextstep-overlay"]')) continue;
      for (let node: Element | null = hit; node && node !== document.body; node = node.parentElement) {
        const pos = window.getComputedStyle(node).position;
        if (pos !== "fixed" && pos !== "sticky") continue;
        if (node.contains(target)) break;
        const r = node.getBoundingClientRect();
        if (r.top <= 1 && r.height < window.innerHeight * 0.3) inset = Math.max(inset, r.bottom);
        break;
      }
      break;
    }
  }
  return inset;
}

function rectOf(el: Element | null): TourRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return isUsableRect(r) ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
}

function find(selector: string | undefined): Element | null {
  if (!selector) return null;
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

function subscribeViewport(cb: () => void) {
  window.addEventListener("resize", cb);
  window.visualViewport?.addEventListener("resize", cb);
  return () => {
    window.removeEventListener("resize", cb);
    window.visualViewport?.removeEventListener("resize", cb);
  };
}

function useViewport(): { width: number; height: number } {
  const key = React.useSyncExternalStore(
    subscribeViewport,
    () => `${window.innerWidth}x${window.innerHeight}`,
    () => "1280x800",
  );
  return React.useMemo(() => {
    const [width, height] = key.split("x").map(Number);
    return { width, height };
  }, [key]);
}

function useReducedMotion(): boolean {
  return React.useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** Beder nextstepjs måle spotlyset igen (den måler kun ved trinskift og resize). */
function remeasure() {
  window.dispatchEvent(new Event("resize"));
}

const CSS = `
[data-tour-frame] { box-sizing: border-box; }
[data-tour-frame] > [data-tour-frame-card] > * {
  max-height: var(--tour-max-h) !important;
  overflow-y: auto !important;
  margin: 0 !important;
}
[data-tour-frame^="sheet"] > [data-tour-frame-card] > * {
  width: 100% !important;
  max-width: none !important;
  box-shadow: 0 -12px 40px -12px rgb(0 0 0 / 0.35) !important;
}
[data-tour-frame="sheet-bottom"] > [data-tour-frame-card] > * {
  border-radius: 16px 16px 0 0 !important;
  border-bottom-width: 0 !important;
  padding-bottom: env(safe-area-inset-bottom);
}
[data-tour-frame="sheet-top"] > [data-tour-frame-card] > * {
  border-radius: 0 0 16px 16px !important;
  border-top-width: 0 !important;
  box-shadow: 0 12px 40px -12px rgb(0 0 0 / 0.35) !important;
  padding-top: env(safe-area-inset-top);
}
[data-tour-frame-note] {
  display: flex; gap: 8px; align-items: flex-start;
  font: 500 13px/1.4 inherit; font-family: inherit;
  background: var(--primary, #171717); color: var(--primary-foreground, #fff);
  padding: 8px 12px; border-radius: 10px; margin: 0 0 8px;
  box-shadow: 0 6px 20px -8px rgb(0 0 0 / 0.4);
}
[data-tour-frame^="sheet"] [data-tour-frame-note] { margin: 8px 8px 8px; }
[data-tour-frame="sheet-top"] [data-tour-frame-note] { order: 2; }
@media (prefers-reduced-motion: no-preference) {
  [data-tour-frame="float"] { transition: transform 220ms cubic-bezier(.2,.8,.2,1), opacity 160ms ease; }
  [data-tour-frame^="sheet"] { animation: tour-sheet-in 240ms cubic-bezier(.2,.8,.2,1); }
  [data-tour-frame="sheet-top"] { animation-name: tour-sheet-in-top; }
}
@keyframes tour-sheet-in { from { transform: translateY(100%); } to { transform: none; } }
@keyframes tour-sheet-in-top { from { transform: translateY(-100%); } to { transform: none; } }
`;

export interface TourCardFrameProps {
  /** Trinnets selector (props.step.selector). Udelades = centreret trin. */
  selector?: string;
  /** Trinnets foretrukne side på større skærme (props.step.side). */
  side?: TourSide | string;
  /** Skifter for hvert trin (props.currentStep). */
  stepKey: number | string;
  /**
   * Note over kortet, når målet er flyttet til menuknappen (trinnets `menuNote`). `true` =
   * standardteksten (dansk); en streng = appens egen tekst.
   */
  menuNote?: boolean | string;
  children: React.ReactNode;
}

/**
 * Placerer rundturens kort. Pak appens kort ind: `<TourCardFrame selector={props.step.selector}
 * side={props.step.side} stepKey={props.currentStep}>…kortet…</TourCardFrame>`.
 */
export function TourCardFrame({ selector, side, stepKey, menuNote, children }: TourCardFrameProps) {
  const viewport = useViewport();
  const reduce = useReducedMotion();
  const sheet = React.useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(TOUR_SHEET_QUERY);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia(TOUR_SHEET_QUERY).matches,
    () => false,
  );
  const cardRef = React.useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = React.useState({ width: 380, height: 360 });
  const [edge, setEdge] = React.useState<"top" | "bottom">("bottom");
  const [place, setPlace] = React.useState<FloatPlacement | null>(null);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  // Kortets størrelse (til placering).
  React.useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      setCardSize((prev) => (Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1 ? prev : { width: r.width, height: r.height }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mounted, sheet]);

  // Ved trinskift: rul målet fri af kortet og vælg arkets kant.
  const sizeRef = React.useRef(cardSize);
  React.useLayoutEffect(() => {
    sizeRef.current = cardSize;
  }, [cardSize]);
  React.useEffect(() => {
    let settle = 0;
    const timer = window.setTimeout(() => {
      const el = find(selector);
      const rect = rectOf(el);
      if (!el || !rect) {
        setEdge("bottom");
        return;
      }
      const vp = { width: window.innerWidth, height: window.innerHeight };
      const fixed = isPinned(el);
      const inset = fixed ? 0 : topInset(el);
      const scroller = scrollParent(el);
      let delta = 0;
      if (sheet) {
        const plan = planSheet({
          target: rect,
          viewport: vp,
          sheetHeight: Math.min(sizeRef.current.height || sheetMaxHeight(vp), sheetMaxHeight(vp)),
          fixed,
          topInset: inset,
          scrollRoom: { up: scroller.scrollTop, down: Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) },
        });
        setEdge(plan.edge);
        delta = plan.scrollBy;
      } else {
        delta = floatScrollBy({ target: rect, viewport: vp, fixed, topInset: inset });
      }
      if (Math.abs(delta) > 1) {
        scroller.scrollBy({ top: delta, behavior: reduce ? "auto" : "smooth" });
        settle = window.setTimeout(remeasure, reduce ? 30 : 450);
      } else {
        remeasure();
      }
    }, 80);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(settle);
    };
  }, [selector, stepKey, sheet, reduce, viewport.width, viewport.height]);

  // Kort ved siden af målet: følg målet ved rulning og størrelsesændring.
  React.useEffect(() => {
    if (sheet) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = rectOf(find(selector));
        const next = placeFloatingCard({
          target: rect,
          card: sizeRef.current,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          preferred: (side as TourSide | undefined) || undefined,
        });
        setPlace((prev) =>
          prev && prev.left === next.left && prev.top === next.top && prev.side === next.side && prev.maxHeight === next.maxHeight ? prev : next,
        );
      });
    };
    measure();
    const poll = window.setInterval(measure, 100);
    const stop = window.setTimeout(() => window.clearInterval(poll), 1800);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(poll);
      window.clearTimeout(stop);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [sheet, selector, side, stepKey, cardSize.width, cardSize.height]);

  if (!mounted) return null;
  const note = menuNote ? (
    <div data-tour-frame-note="" role="note">
      <span aria-hidden="true">☰</span>
      <span>{typeof menuNote === "string" ? menuNote : TOUR_MENU_NOTE_DA}</span>
    </div>
  ) : null;

  if (sheet) {
    const maxH = sheetMaxHeight(viewport);
    return createPortal(
      <div
        data-tour-frame={`sheet-${edge}`}
        ref={cardRef}
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          [edge]: 0,
          zIndex: 1000,
          display: "flex",
          flexDirection: "column",
          ["--tour-max-h" as string]: `${maxH - (note ? 52 : 0)}px`,
        }}
      >
        <style>{CSS}</style>
        {note}
        <div data-tour-frame-card="">{children}</div>
      </div>,
      document.body,
    );
  }

  const p = place ?? placeFloatingCard({ target: null, card: cardSize, viewport });
  return createPortal(
    <div
      data-tour-frame="float"
      ref={cardRef}
      data-tour-side={p.side}
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        zIndex: 1000,
        transform: `translate(${p.left}px, ${p.top}px)`,
        opacity: place ? 1 : 0,
        maxWidth: `calc(100vw - 24px)`,
        ["--tour-max-h" as string]: `${p.maxHeight - (note ? 52 : 0)}px`,
      }}
    >
      <style>{CSS}</style>
      {note}
      <div data-tour-frame-card="">{children}</div>
    </div>,
    document.body,
  );
}
