// "Vis som rolle" (ejeren, 9/12-2026): en superadmin kan på sin EGEN konto se Simulant som Vejleder,
// Elevansvarlig eller Elev til demoer. Ingen demo-brugere, intet kontoskift, ingen impersonation.
// 16/12-2026: vejledere (workspace_admin) og elevansvarlige kan også, men kun nedad og kun i den
// skole, de har valgt (aktiv skole): Vejleder → Elevansvarlig/Elev, Elevansvarlig → Elev.
//
// Ren logik uden IO (bruges af server, endpoint og komponent). Regler:
//   - Superadmins kan vælge alle visninger (se isViewAsSuperadmin).
//   - Vejledere og elevansvarlige kan vælge roller under deres egen i den aktive skole
//     (viewAsOptionsFor), og visningen gælder kun i den skole (viewAsAllowed).
//   - Visningen kan aldrig give en højere rolle end brugerens egen i skolen (effectiveRole).
//   - Kan brugeren ikke (længere) vælge visningen, ignoreres en gemt visning helt.

import type { Role } from "./permissions";

/** Roller man kan se Simulant som. `null` = egen rolle. */
export const VIEW_AS_ROLES = ["workspace_admin", "student_manager", "student"] as const;
export type ViewAsRole = (typeof VIEW_AS_ROLES)[number];

/** Faste rollenavne i UI. */
export const ROLE_LABELS_DA: Readonly<Record<Role, string>> = {
  superadmin: "Superadmin",
  workspace_admin: "Vejleder",
  student_manager: "Elevansvarlig",
  student: "Elev",
};

const RANK: Readonly<Record<Role, number>> = {
  student: 0,
  student_manager: 1,
  workspace_admin: 2,
  superadmin: 3,
};

/** Roller, der må vælge en visning (ud over superadmin): de skal have noget under sig. */
export const VIEW_AS_STAFF_ROLES = ["workspace_admin", "student_manager"] as const;

/**
 * Better Auths organization-plugin kan gemme flere roller kommasepareret ("member,workspace_admin").
 * Den højeste vejleder-/elevansvarlig-rolle i feltet, ellers null.
 */
export function staffRoleOf(raw: string | null | undefined): (typeof VIEW_AS_STAFF_ROLES)[number] | null {
  if (!raw) return null;
  const parts = raw.split(",").map((r) => r.trim());
  for (const r of VIEW_AS_STAFF_ROLES) if (parts.includes(r)) return r;
  return null;
}

/** Om rollefeltet (evt. kommasepareret) indeholder `role`. */
export function hasRole(raw: string | null | undefined, role: string): boolean {
  return !!raw && raw.split(",").some((r) => r.trim() === role);
}

export function isViewAsRole(value: unknown): value is ViewAsRole {
  return typeof value === "string" && (VIEW_AS_ROLES as readonly string[]).includes(value);
}

/** Rang for en kendt Simulant-rolle, ellers null. */
export function roleRank(role: string | null | undefined): number | null {
  if (role == null) return null;
  if (Object.prototype.hasOwnProperty.call(RANK, role)) return RANK[role as Role];
  // Kommaseparerede roller ("member,workspace_admin"): den højeste kendte.
  if (!role.includes(",")) return null;
  let best: number | null = null;
  for (const part of role.split(",")) {
    const r = part.trim();
    if (Object.prototype.hasOwnProperty.call(RANK, r)) best = Math.max(best ?? -1, RANK[r as Role]);
  }
  return best;
}

/**
 * Hvilke visninger en bruger kan vælge, givet hendes rigtige rolle ("superadmin" for platformens
 * superadmins, ellers rollen i den aktive skole). Kun roller under hendes egen; tom = ingen vælger.
 */
export function viewAsOptionsFor(selfRole: string | null | undefined): ViewAsRole[] {
  const self = roleRank(selfRole);
  if (self == null || self < RANK.student_manager) return [];
  return VIEW_AS_ROLES.filter((r) => RANK[r] < self);
}

/** Om en bruger med `selfRole` kan vælge visningen `role` (kun nedad). */
export function viewAsAllowed(selfRole: string | null | undefined, role: unknown): role is ViewAsRole {
  return isViewAsRole(role) && viewAsOptionsFor(selfRole).includes(role);
}

/**
 * Om en gemt visning gælder for en vejleder/elevansvarlig (ikke superadmin) lige nu: kun i den skole,
 * hvor den blev valgt (= den aktive skole), og kun hvis rollen stadig er under brugerens egen der.
 */
export function staffViewAsValid(input: {
  viewAsRole: unknown;
  /** Brugerens rolle i den aktive skole (fra databasen). */
  staffRole: string | null | undefined;
  /** Skolen, visningen blev valgt i. */
  rowOrganizationId: string | null | undefined;
  /** Sessionens aktive skole. */
  activeOrganizationId: string | null | undefined;
}): boolean {
  if (!input.activeOrganizationId || input.rowOrganizationId !== input.activeOrganizationId) return false;
  return viewAsAllowed(input.staffRole, input.viewAsRole);
}

/** "Tilbage til …" i banneret: egen rolle med lille forbogstav (fx "Tilbage til vejleder"). */
export function backToLabel(selfRole: string | null | undefined): string {
  const r = roleRank(selfRole) == null ? "superadmin" : (selfRole as Role);
  return `Tilbage til ${ROLE_LABELS_DA[r].toLowerCase()}`;
}

export interface EffectiveRoleInput {
  /** Brugerens rigtige rolle i den aktive skole (som appen selv har bestemt den). */
  realRole: string | null | undefined;
  /** Den gemte visning (fra sessionen), eller null. */
  viewAsRole: string | null | undefined;
  /** Om brugeren må bruge visningen (superadmin, eller vejleder/elevansvarlig med gyldig visning). */
  isSuperadmin: boolean;
}

/**
 * Den rolle appen skal bruge. Visningen gælder kun, når brugeren må bruge den, og kun nedad:
 * resultatet er aldrig højere end `realRole`. Ingen rolle i skolen (null) forbliver null,
 * og en ukendt rolle røres ikke.
 */
export function effectiveRole<R extends string | null | undefined>(input: EffectiveRoleInput & { realRole: R }): R | ViewAsRole {
  const { realRole, viewAsRole, isSuperadmin } = input;
  if (!isSuperadmin || !isViewAsRole(viewAsRole)) return realRole;
  const real = roleRank(realRole);
  if (real == null) return realRole;
  return RANK[viewAsRole] < real ? viewAsRole : realRole;
}

/**
 * Hvem må vælge en visning: brugere med `member.role = 'superadmin'` i mindst én skole
 * (det omfatter Consoles admin-team, `SIMULANT_ADMIN_TEAM_ID`) eller `user.role = 'admin'`
 * (Better Auths admin-plugin). Det er de to måder, Simulant i dag giver superadmin-adgang på.
 */
export function isViewAsSuperadmin(input: {
  memberRoles: readonly (string | null | undefined)[];
  userRole?: string | null;
}): boolean {
  if (input.userRole === "admin") return true;
  return input.memberRoles.some((r) => r === "superadmin" || (!!r && r.split(",").some((p) => p.trim() === "superadmin")));
}

export type ParsedViewAsBody = { ok: true; role: ViewAsRole | null } | { ok: false; error: string };

/** Body til POST /view-as: `{ role: "student" | "student_manager" | "workspace_admin" | null }`. */
// Om rollen må vælges, afgøres af endpointet (viewAsAllowed med brugerens rigtige rolle).
export function parseViewAsBody(body: unknown): ParsedViewAsBody {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Body skal være et objekt" };
  if (!("role" in body)) return { ok: false, error: "role mangler" };
  const role = (body as { role: unknown }).role;
  if (role === null || role === "" || role === "superadmin") return { ok: true, role: null };
  if (isViewAsRole(role)) return { ok: true, role };
  return { ok: false, error: "Ugyldig rolle" };
}

/** Cookie-navn (uden `__Secure-`-præfiks) på hintet om, at sessionen har en visning. */
export const VIEW_AS_COOKIE = "better-auth.view_as";

/**
 * Om forespørgslen har hint-cookien. Uden hint slås databasen ikke op (de fleste forespørgsler).
 * Hintet er kun et hint: sandheden er rækken i `view_as`.
 */
export function hasViewAsHint(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => {
    const name = part.split("=")[0]?.trim();
    return name === VIEW_AS_COOKIE || name === `__Secure-${VIEW_AS_COOKIE}`;
  });
}

// --- Guides (onboarding_progress) --------------------------------------------------------------
// Mens en superadmin ser som en anden rolle, gemmes rundturens fremdrift under en egen nøgle pr.
// rolle (`va:<rolle>:<system>`), så demoen viser rundturen som en ny bruger i rollen ville se den,
// og superadminens egne guides ikke markeres som set. Nøglen indeholder ":", så den kan aldrig
// forveksles med et rigtigt system-slug.

const VIEW_AS_SYSTEM_PREFIX = "va:";

export function viewAsSystemKey(system: string, role: ViewAsRole): string {
  return `${VIEW_AS_SYSTEM_PREFIX}${role}:${system}`;
}

/** `{ role, system }` for en visnings-nøgle, ellers null (almindeligt system). */
export function parseViewAsSystemKey(key: string): { role: ViewAsRole; system: string } | null {
  if (!key.startsWith(VIEW_AS_SYSTEM_PREFIX)) return null;
  const rest = key.slice(VIEW_AS_SYSTEM_PREFIX.length);
  const i = rest.indexOf(":");
  if (i < 0) return null;
  const role = rest.slice(0, i);
  const system = rest.slice(i + 1);
  return isViewAsRole(role) && system ? { role, system } : null;
}

/** Rækker der hører til visningen `viewAs` (null = brugerens egne), med system-slug uden præfiks. */
export function onboardingRowsForView<T extends { system: string }>(rows: readonly T[], viewAs: ViewAsRole | null): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const parsed = parseViewAsSystemKey(row.system);
    if (viewAs == null) {
      if (!row.system.startsWith(VIEW_AS_SYSTEM_PREFIX)) out.push(row);
    } else if (parsed && parsed.role === viewAs) {
      out.push({ ...row, system: parsed.system });
    }
  }
  return out;
}

// --- Aktivitet ---------------------------------------------------------------------------------

/** Metadata-nøgle, der mærker en handling lavet mens en bruger så Simulant som en anden rolle. */
export const VIEW_AS_METADATA_KEY = "viewAsRole";

export function markViewAsMetadata(
  metadata: Record<string, unknown> | undefined,
  viewAs: ViewAsRole | null,
): Record<string, unknown> | undefined {
  if (!viewAs) return metadata;
  return { ...(metadata ?? {}), [VIEW_AS_METADATA_KEY]: viewAs };
}

/** SQL-fragment (tekst) der udelukker mærkede rækker fra fremgang og rangliste. */
export const NOT_VIEW_AS_SQL = `coalesce(metadata, '') not like '%"${VIEW_AS_METADATA_KEY}":%'`;
