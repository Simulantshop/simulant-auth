// Fælles onboarding-rejse for Simulant. Ren logik uden IO og uden server-only, så modulet
// kan bruges både på serveren og i klienten (`@simulant/auth/onboarding`).
//
// Regler (ejeren, 4/12-2026):
//   - Alle skal igennem hvert systems rundtur. Rundturen må lukkes ("Luk – fortsæt senere", på
//     brugerens eget ansvar), men den starter automatisk igen ved næste besøg, indtil den er gennemført.
//   - Rejsen starter altid i My Simulant og fortsætter system for system.
//   - Et system er kun set, når rundturen er gennemført (completed), aldrig når den er startet eller lukket.
//
// Hvilke systemer en bruger skal igennem afhænger af rollen og af, hvilke apps skolen har slået
// til i Console (org.metadata.entitlements; slugs fra Consoles APP_CATALOG i src/lib/apps.ts).

import type { Role } from "./permissions";

export interface JourneySystem {
  /** Slug som i Consoles APP_CATALOG og org.metadata.entitlements ("my" og "console" er altid til stede). */
  slug: string;
  name: string;
  url: string;
}

const STAFF_ROLES: readonly Role[] = ["superadmin", "workspace_admin", "student_manager"];
const TEACHER_ROLES: readonly Role[] = ["superadmin", "workspace_admin"];

/**
 * Alle systemer, der kan indgå i rejsen, i den rækkefølge de vises. Navne og adresser følger
 * Consoles APP_CATALOG. Kræver `entitlement` ikke noget, er systemet altid med (My, Console).
 * `roles` begrænser systemet til bestemte roller (samme regler som i My og velkomstmailen:
 * Console for lærere og elevansvarlige, Teachbase kun for lærere og superadmins).
 */
interface JourneyEntry extends JourneySystem {
  entitlement: string | null;
  roles?: readonly Role[];
  /**
   * Med, når skolen har mindst ét andet system slået til (uden egen adgangsnøgle). Bruges af
   * Insights, som er åben for alle, men kun viser tal fra skolens andre systemer.
   */
  requiresAnySystem?: boolean;
}

const ENTRIES: readonly JourneyEntry[] = [
  { slug: "my", name: "My Simulant", url: "https://my.simulant.shop", entitlement: null },
  { slug: "console", name: "Console", url: "https://console.simulant.shop", entitlement: null, roles: STAFF_ROLES },
  { slug: "teachbase", name: "Teachbase", url: "https://teachbase.simulant.shop", entitlement: "teachbase", roles: TEACHER_ROLES },
  { slug: "task", name: "Task", url: "https://task.simulant.shop", entitlement: "task" },
  { slug: "docs", name: "Manual", url: "https://manual.simulant.shop", entitlement: "docs" },
  { slug: "virk", name: "Virk", url: "https://virk.simulant.shop", entitlement: "virk" },
  { slug: "nordbank", name: "Nordbank", url: "https://nordbank.simulant.shop", entitlement: "nordbank" },
  // Forhandler åbnes via My Simulants liste over skolens butikker (samme mål som app-kortet i My).
  { slug: "forhandler", name: "Forhandler", url: "https://my.simulant.shop/forhandlere", entitlement: "forhandler" },
  // Elevens egen webshop (afløser PrestaShop under samme "forhandler"-adgang). Butikkerne åbnes fra
  // skolens butiksliste i My; rundturen ligger i butikkens /admin.
  { slug: "simulishop", name: "Simulishop", url: "https://my.simulant.shop/forhandlere", entitlement: "forhandler" },
  { slug: "pos", name: "SimPOS", url: "https://pos.simulant.shop", entitlement: "pos" },
  { slug: "shipping", name: "Shipping", url: "https://shipping.simulant.shop", entitlement: "shipping" },
  { slug: "expense", name: "Expense", url: "https://expense.simulant.shop", entitlement: "expense" },
  { slug: "salary", name: "Salary", url: "https://salary.simulant.shop", entitlement: "salary" },
  { slug: "skat", name: "SKAT", url: "https://skat.simulant.shop", entitlement: "skat" },
  { slug: "nemrefusion", name: "NemRefusion", url: "https://nemrefusion.simulant.shop", entitlement: "nemrefusion" },
  { slug: "efforsikring", name: "EF Forsikring", url: "https://forsikring.simulant.shop", entitlement: "efforsikring" },
  { slug: "simsign", name: "SimSign", url: "https://simsign.simulant.shop", entitlement: "simsign" },
  { slug: "simdesk", name: "Simdesk", url: "https://simdesk.simulant.shop", entitlement: "simdesk" },
  { slug: "klaviyo", name: "Klaviyo", url: "https://klaviyo.simulant.shop", entitlement: "klaviyo" },
  // Insights er åben for alle (sidemenuen og velkomstmailen) og samler tal fra de andre systemer,
  // så den kommer til sidst og kun, når skolen har mindst ét system slået til.
  { slug: "insights", name: "Insights", url: "https://insights.simulant.shop", entitlement: null, requiresAnySystem: true },
];

/** Sprog for rejsens tekster (samme som @simulant/i18n: dansk standard, engelsk oversættelse). */
export type JourneyLocale = "da" | "en";

/**
 * Engelske navne på systemer, hvor navnet ikke er et produktnavn. Systemnavnene er i dag
 * produktnavne og hedder det samme på begge sprog; mangler et slug her, bruges det danske navn.
 */
const NAMES_EN: Readonly<Record<string, string>> = {
  docs: "Manual",
};

/** Systemets navn på det valgte sprog (ukendt slug = slug). */
export function journeySystemName(slug: string, locale: JourneyLocale | string | null | undefined = "da"): string {
  const entry = ENTRIES.find((e) => e.slug === slug);
  if (locale === "en" && NAMES_EN[slug]) return NAMES_EN[slug];
  return entry?.name ?? slug;
}

/** Systemet med navnet på det valgte sprog (fx til "Next: <system>"). null forbliver null. */
export function localizeJourneySystem<T extends JourneySystem | null>(
  system: T,
  locale: JourneyLocale | string | null | undefined,
): T {
  if (!system) return system;
  const name = ENTRIES.some((e) => e.slug === system.slug) ? journeySystemName(system.slug, locale) : system.name;
  return { ...system, name } as T;
}

/** Startsiden for rejsen. */
export const JOURNEY_HOME: JourneySystem = { slug: "my", name: "My Simulant", url: "https://my.simulant.shop" };

/** Alle systemer, der kan indgå i rejsen (uden rolle-/skolefilter), i rækkefølge. */
export const JOURNEY_SYSTEMS: readonly JourneySystem[] = ENTRIES.map(({ slug, name, url }) => ({ slug, name, url }));

const SYSTEM_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Gyldigt system-slug til lagring (også systemer, der endnu ikke er i rejsen, fx en butik). */
export function isValidSystemSlug(system: unknown): system is string {
  return typeof system === "string" && SYSTEM_SLUG.test(system);
}

function asRole(role: string | null | undefined): Role {
  return role === "superadmin" || role === "workspace_admin" || role === "student_manager" ? role : "student";
}

export interface JourneyInput {
  /** Rollen i den aktive skole (ukendt eller tom = student). */
  role: string | null | undefined;
  /** Skolens aktive apps (org.metadata.entitlements). Arkiverede skoler: send []. */
  enabledSystems: readonly string[] | null | undefined;
  /**
   * Systemer der har en tvungen rundtur i drift (udrulles app for app). Udeladt/null = alle.
   * My Simulant er altid med. Se `parseLiveSystems`.
   */
  liveSystems?: readonly string[] | null;
}

/** De systemer brugeren skal igennem, i rækkefølge. My Simulant er altid først. */
export function onboardingJourney(input: JourneyInput): JourneySystem[] {
  const role = asRole(input.role);
  const enabled = new Set(input.enabledSystems ?? []);
  const live = input.liveSystems ? new Set(input.liveSystems) : null;
  const anySystem = ENTRIES.some((e) => e.entitlement !== null && enabled.has(e.entitlement));
  return ENTRIES.filter(
    (e) =>
      (e.entitlement === null || enabled.has(e.entitlement)) &&
      (!e.requiresAnySystem || anySystem) &&
      (!e.roles || e.roles.includes(role)) &&
      (!live || e.slug === JOURNEY_HOME.slug || live.has(e.slug)),
  ).map(({ slug, name, url }) => ({ slug, name, url }));
}

/**
 * Læser listen over systemer med tvungen rundtur i drift fra en miljøvariabel
 * (fx ONBOARDING_LIVE_SYSTEMS="my,nordbank"). "*" = alle. Tom/ikke sat = kun My Simulant,
 * så rejsen aldrig peger på et system, der endnu ikke kan markere sig som gennemført.
 */
export function parseLiveSystems(raw: string | null | undefined): string[] | null {
  const value = raw?.trim() ?? "";
  if (value === "*") return null;
  const list = value.split(",").map((s) => s.trim().toLowerCase()).filter(isValidSystemSlug);
  return list.includes(JOURNEY_HOME.slug) ? list : [JOURNEY_HOME.slug, ...list];
}

export interface OnboardingProgress {
  system: string;
  startedAt: Date;
  completedAt: Date | null;
  version: number;
  /** Sidst lukket uden at være gennemført (kun når kolonnen findes; se markSystemClosed). */
  closedAt?: Date | null;
  /** Antal gange rundturen er lukket uden at være gennemført. */
  closeCount?: number;
}

/** Hvilken version af hver rundtur der kræves (standard 1). Hæves, når en rundtur ændres meget. */
export type RequiredVersions = Readonly<Record<string, number>>;

/** Er systemets rundtur gennemført i mindst den krævede version? Startet tæller ikke. */
export function isSystemDone(
  progress: readonly OnboardingProgress[] | null | undefined,
  system: string,
  requiredVersions: RequiredVersions = {},
): boolean {
  const row = progress?.find((p) => p.system === system);
  if (!row?.completedAt) return false;
  return row.version >= (requiredVersions[system] ?? 1);
}

export type JourneyStepState = "done" | "next" | "todo";

export interface JourneyStep extends JourneySystem {
  state: JourneyStepState;
}

export interface JourneyStatus {
  steps: JourneyStep[];
  /** Første system der ikke er gennemført, eller null når alt er gennemført. */
  next: JourneySystem | null;
  completed: number;
  total: number;
  done: boolean;
}

/** Rejsen med status pr. system. "next" er det første system, der ikke er gennemført. */
export function journeyStatus(
  journey: readonly JourneySystem[],
  progress: readonly OnboardingProgress[] | null | undefined,
  requiredVersions: RequiredVersions = {},
): JourneyStatus {
  let next: JourneySystem | null = null;
  const steps = journey.map((system): JourneyStep => {
    if (isSystemDone(progress, system.slug, requiredVersions)) return { ...system, state: "done" };
    if (!next) {
      next = system;
      return { ...system, state: "next" };
    }
    return { ...system, state: "todo" };
  });
  const completed = steps.filter((s) => s.state === "done").length;
  return { steps, next, completed, total: steps.length, done: next === null };
}

/**
 * Systemet efter `current` i rejsen, som ikke er gennemført. Bruges til sidste trin i en
 * rundtur ("Næste: <system>"). Er der ikke flere, returneres My Simulant (rejsens hjem),
 * medmindre man står i My Simulant: så null (rejsen er slut).
 */
export function nextSystemAfter(
  journey: readonly JourneySystem[],
  current: string,
  progress: readonly OnboardingProgress[] | null | undefined,
  requiredVersions: RequiredVersions = {},
): JourneySystem | null {
  const index = journey.findIndex((s) => s.slug === current);
  const after = index >= 0 ? journey.slice(index + 1) : journey;
  const candidate = after.find(
    (s) => s.slug !== current && !isSystemDone(progress, s.slug, requiredVersions),
  );
  if (candidate) return candidate;
  // Huller tidligere i rejsen (fx et system der blev slået til senere) samles op til sidst.
  const earlier = journey.find(
    (s) => s.slug !== current && !isSystemDone(progress, s.slug, requiredVersions),
  );
  if (earlier) return earlier;
  return current === JOURNEY_HOME.slug ? null : JOURNEY_HOME;
}
