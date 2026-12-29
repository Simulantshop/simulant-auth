/**
 * Ren logik til elevaktivitet: fremgang pr. system, rangliste og
 * inaktivitet. Ingen DB – testet i activity-logic.test.ts.
 */

import { VIEW_AS_METADATA_KEY, isViewAsRole } from "./view-as-logic";

/** Elever uden aktivitet i mere end så mange dage er "inaktive" og
 *  vises ikke på ranglisten (ejerbeslutning 4/12-2026). */
export const INACTIVE_AFTER_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface KeyAction {
  /** "<entitet>.<verbum>" som appen logger. */
  action: string;
  /** Dansk tekst til eleven, fx "Lav en overførsel". */
  label: string;
  /** Vejledning i manualen (fuld URL på manual.simulant.shop), hvis den findes. */
  guide?: string;
}

export interface AppCatalog {
  app: string;
  name: string;
  keyActions: KeyAction[];
}

export interface UserAppStats {
  app: string;
  /** Antal handlinger i alt. */
  actions: number;
  /** Forskellige handlinger udført (action-slugs). */
  distinctActions: string[];
  /** Minutter registreret via tilstedeværelse. */
  minutes: number;
  /** Dage med handling eller tilstedeværelse. */
  activeDays: number;
  firstAt: number | null;
  lastAt: number | null;
}

export interface AppProgress extends UserAppStats {
  name: string;
  /** Nøglehandlinger udført / i alt (0–1). null hvis appen ingen har. */
  coverage: number | null;
  done: KeyAction[];
  missing: KeyAction[];
}

export function appProgress(stats: UserAppStats, catalog: AppCatalog | undefined): AppProgress {
  const keys = catalog?.keyActions ?? [];
  const seen = new Set(stats.distinctActions);
  const done = keys.filter((k) => seen.has(k.action));
  const missing = keys.filter((k) => !seen.has(k.action));
  return {
    ...stats,
    name: catalog?.name ?? stats.app,
    coverage: keys.length ? done.length / keys.length : null,
    done,
    missing,
  };
}

export function isInactive(lastAt: number | null, now: number = Date.now()): boolean {
  if (lastAt == null) return true;
  return now - lastAt > INACTIVE_AFTER_DAYS * DAY_MS;
}

export interface StudentTotals {
  userId: string;
  name: string | null;
  email: string | null;
  actions: number;
  minutes: number;
  activeDays: number;
  /** Antal apps brugt. */
  apps: number;
  /** Gennemsnitlig dækning af nøglehandlinger over skolens apps (0–1). */
  coverage: number;
  lastAt: number | null;
}

/**
 * Point: dækning vægter mest (det er læring), derefter aktive dage og
 * handlinger. Logaritme på handlinger, så spam-klik ikke vinder.
 */
export function score(s: Pick<StudentTotals, "coverage" | "activeDays" | "actions" | "apps">): number {
  return Math.round(s.coverage * 600 + Math.min(s.activeDays, 60) * 4 + Math.log2(1 + s.actions) * 15 + s.apps * 10);
}

export interface Leaderboard {
  ranked: Array<StudentTotals & { rank: number; score: number }>;
  inactive: StudentTotals[];
}

export function leaderboard(students: StudentTotals[], now: number = Date.now()): Leaderboard {
  const active = students.filter((s) => !isInactive(s.lastAt, now));
  const inactive = students
    .filter((s) => isInactive(s.lastAt, now))
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
  const scored = active
    .map((s) => ({ ...s, score: score(s) }))
    .sort((a, b) => b.score - a.score || (b.lastAt ?? 0) - (a.lastAt ?? 0));
  let rank = 0;
  let prev: number | null = null;
  const ranked = scored.map((s, i) => {
    if (s.score !== prev) rank = i + 1;
    prev = s.score;
    return { ...s, rank };
  });
  return { ranked, inactive };
}

/** Dansk kalenderdag (YYYY-MM-DD) for et tidspunkt. */
export function danishDay(ts: number): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date(ts));
}

/**
 * SQL-udtryk (SQLite) for den danske kalenderdag af en ms-kolonne; samme svar som `danishDay`.
 * Sommertid (UTC+2) fra sidste søndag i marts til sidste søndag i oktober, begge kl. 01 UTC.
 */
export function danishDaySql(column: string): string {
  const s = `(${column} / 1000)`;
  const lastSunday = (month: string) =>
    `unixepoch(strftime('%Y', ${s}, 'unixepoch') || '-${month}-25', 'weekday 0', '+1 hour')`;
  return `date(${s} + case when ${s} >= ${lastSunday("03")} and ${s} < ${lastSunday("10")} then 7200 else 3600 end, 'unixepoch')`;
}

/**
 * Mindste afstand mellem to presence-signaler, der tæller hver sit minut.
 * Lidt under 60 s, så et klientur, der pinger hvert 60. sekund, ikke mister
 * hvert andet minut på grund af netværksforsinkelse og timer-drift.
 */
export const PRESENCE_MIN_GAP_MS = 55_000;

/** Tæller et presence-signal som et nyt minut? */
export function countsAsNewMinute(lastSeenAt: number, now: number): boolean {
  return now - lastSeenAt >= PRESENCE_MIN_GAP_MS;
}

// Hele ord (camelCase/snake_case deles op), så fx companyId ikke rammes af "pan".
const SECRET_WORDS = new Set(["pan", "pin", "cpr", "cvv", "cvc", "iban", "otp"]);
const SECRET_PART = /pass(word|wd)?|secret|token|api_?key|card_?number|kortnummer|personnummer/i;
function isSecretKey(k: string): boolean {
  if (SECRET_PART.test(k)) return true;
  const words = k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  return words.some((w) => SECRET_WORDS.has(w));
}

/** Fjerner felter der ligner hemmeligheder og begrænser størrelsen. */
export function sanitizeMetadata(meta: Record<string, unknown> | undefined): string | null {
  if (!meta) return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (isSecretKey(k)) continue;
    if (typeof v === "string") clean[k] = v.slice(0, 500);
    else if (v === null || typeof v === "number" || typeof v === "boolean") clean[k] = v;
    else clean[k] = JSON.parse(JSON.stringify(v ?? null));
  }
  const json = JSON.stringify(clean);
  if (json.length <= 4000) return json;
  // Mærket fra "Vis som rolle" skal overleve afkortningen, ellers tæller demoen som rigtigt arbejde.
  const viewAs = clean[VIEW_AS_METADATA_KEY];
  return JSON.stringify({ truncated: true, ...(isViewAsRole(viewAs) ? { [VIEW_AS_METADATA_KEY]: viewAs } : {}) });
}

export const ACTION_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
