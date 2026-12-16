// Virksomhedens stamdata, synlige skoler og rollenavne. Ren logik uden IO og uden server-only,
// så modulet kan importeres både på serveren (`@simulant/auth/server`) og i klienten (`@simulant/auth/company`).
//
// I Simulant er én better-auth-organisation både skolen (org.name, fx "Aarhus Business College")
// og elevernes virksomhed. Virksomhedens stamdata står i org.metadata (Console skriver dem):
//   companyName, cvr, companyForm, industryCode, industryName, startDate (top-level)
//   sender = { name, address, postcode, city, phone, email } (adresse/kontakt; top-level som fallback)

import type { Role } from "./permissions";
import { toOrgMetadata, type OrgMetadata } from "./org-metadata";

export { parseOrgMetadata, toOrgMetadata } from "./org-metadata";
export type { OrgMetadata } from "./org-metadata";

export interface OrgLike {
  id: string;
  name: string;
  slug?: string | null;
  /** JSON-streng fra databasen eller et allerede parset objekt. */
  metadata?: unknown;
}

export interface SimulantCompany {
  id: string;
  name: string;
  school: string;
  hostname: string;
  url: string;
  mark: string;
}

export interface CompanyFacts {
  name: string;
  cvr: string | null;
  companyForm: string | null;
  industryCode: string | null;
  industryName: string | null;
  startDate: string | null;
  address: string | null;
  postcode: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  schoolName: string;
  /** metadata = companyName eller sender.name, directory = KNOWN_COMPANIES, org = org.name. */
  source: "metadata" | "directory" | "org";
}

const COMPANY_HOSTNAME = /^(?!-)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.simulant\.shop$/;

/** Opret en katalogpost; afviser værtsnavne uden for *.simulant.shop. */
export function defineCompany(id: string, name: string, school: string, hostname: string, mark: string): SimulantCompany {
  const h = hostname.trim().toLowerCase();
  if (!COMPANY_HOSTNAME.test(h)) throw new Error(`Invalid Simulant company hostname: ${hostname}`);
  return { id, name, school, hostname: h, url: `https://${h}`, mark };
}

/**
 * Fast katalog over elevvirksomheder (flyttet fra simulant-my/src/lib/simulant-companies.ts).
 * Bruges som fallback, når org.metadata.companyName ikke er sat. Matches på skolens navn (org.name)
 * eller slug (id, subdomæne eller skolens navn som slug).
 */
export const KNOWN_COMPANIES: readonly SimulantCompany[] = [
  defineCompany("db-design", "DB Design", "Tradium", "db-design.simulant.shop", "DB"),
  defineCompany("triangular", "Triangular", "Aarhus Business College", "triangular.simulant.shop", "TR"),
  defineCompany("tec-officesupplier", "OfficeSupplier", "TietgenSkolen", "officesupplier.simulant.shop", "OS"),
];

/** Gamle subdomæner, der stadig skal finde virksomheden (suppliershop.simulant.shop viderestiller til officesupplier). */
const LEGACY_SLUGS: Readonly<Record<string, string>> = { suppliershop: "tec-officesupplier" };

const norm = (s: string) => s.normalize("NFKC").trim().toLocaleLowerCase("da").replace(/\s+/g, " ");
const slugify = (s: string) =>
  norm(s)
    .replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Elevvirksomheden for en skole efter skolens navn i Console. */
export function companyForSchool(schoolName: string | null | undefined): SimulantCompany | null {
  if (!schoolName?.trim()) return null;
  const key = norm(schoolName);
  return KNOWN_COMPANIES.find((c) => norm(c.school) === key) ?? null;
}

/** Elevvirksomheden for en slug (katalog-id, subdomæne eller skolens navn som slug). */
export function companyForSlug(slug: string | null | undefined): SimulantCompany | null {
  if (!slug?.trim()) return null;
  const key = slugify(slug);
  return (
    KNOWN_COMPANIES.find(
      (c) => c.id === key || c.hostname.split(".")[0] === key || slugify(c.school) === key || LEGACY_SLUGS[key] === c.id,
    ) ?? null
  );
}

function str(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** CVR-nummer som 8 cifre (mellemrum fjernes), ellers null. */
export function normalizeCvr(v: unknown): string | null {
  const s = str(v)?.replace(/\s+/g, "");
  return s && /^\d{8}$/.test(s) ? s : null;
}

/** Samlede stamdata for elevvirksomheden bag en organisation. */
export function companyFacts(org: OrgLike): CompanyFacts {
  const meta = toOrgMetadata(org.metadata);
  const sender = asRecord(meta.sender);
  const schoolName = org.name;
  const contact = (key: string) => str(sender[key]) ?? str(meta[key]);

  let name: string;
  let source: CompanyFacts["source"];
  const metaName = str(meta.companyName);
  const known = companyForSchool(org.name) ?? companyForSlug(org.slug) ?? companyForSlug(str(meta.slug));
  const senderName = str(sender.name);
  if (metaName) {
    name = metaName;
    source = "metadata";
  } else if (known) {
    name = known.name;
    source = "directory";
  } else if (senderName && norm(senderName) !== norm(schoolName)) {
    name = senderName;
    source = "metadata";
  } else {
    name = org.name;
    source = "org";
  }

  return {
    name,
    cvr: normalizeCvr(meta.cvr),
    companyForm: str(meta.companyForm),
    industryCode: str(meta.industryCode),
    industryName: str(meta.industryName),
    startDate: str(meta.startDate),
    address: contact("address"),
    postcode: contact("postcode"),
    city: contact("city"),
    phone: contact("phone"),
    email: contact("email"),
    schoolName,
    source,
  };
}

/**
 * Navne-mønstre for interne og test-organisationer, der skjules, selv om meta.internal ikke er sat:
 * - "Simulant Admin" (platformens egen org; Console tæller den heller ikke med)
 * - "Simulant E2E Test School" (e2e-tests)
 * - navne der slutter på " Test"
 * - "Simutest"
 * Sæt hellere `metadata.internal = true` på nye interne orgs end at udvide listen.
 */
export const INTERNAL_ORG_NAME_PATTERNS: readonly RegExp[] = [
  /\bsimulant admin\b/i,
  /^simulant e2e test school$/i,
  / test$/i,
  /^simutest$/i,
];

/** Er navnet en kendt intern/test-organisation? */
export function isInternalOrgName(name: string | null | undefined): boolean {
  const n = name?.trim();
  return !!n && INTERNAL_ORG_NAME_PATTERNS.some((re) => re.test(n));
}

/**
 * Skal skolen vises i oversigter? Nej, hvis den er arkiveret (`archived`), demo (`isDemo`, samme felt som
 * Console's demo-hold bruger) eller intern (`internal === true`). Giv navnet med for også at tjekke navne-mønstrene.
 */
export function isVisibleSchool(meta: unknown, name?: string | null): boolean {
  const m: OrgMetadata = toOrgMetadata(meta);
  if (m.archived || m.isDemo || m.internal === true) return false;
  return !isInternalOrgName(name);
}

/** Modsat af isVisibleSchool for en hel organisation (metadata som streng eller objekt). */
export function isHiddenOrg(org: { name: string; metadata?: unknown }): boolean {
  return !isVisibleSchool(org.metadata, org.name);
}

export const ROLE_LABELS_DA: Readonly<Record<Role, string>> = {
  student: "Elev",
  student_manager: "Elevansvarlig",
  workspace_admin: "Vejleder",
  superadmin: "Superadmin",
};

export const ROLE_LABELS_EN: Readonly<Record<Role, string>> = {
  student: "Student",
  student_manager: "Student supervisor",
  workspace_admin: "Teacher",
  superadmin: "Superadmin",
};
