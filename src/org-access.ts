// Hvilke skoler (organisationer) må en bruger vælge i en skolevælger? Ren logik, ingen IO.
// Testet i org-access.test.ts. Samme regel i alle apps:
//   - Platformens superadmin (superadmin i Consoles admin-team): alle skoler.
//   - Alle andre: kun skoler, de er medlem af.
//   - Arkiverede skoler og selve admin-teamet vises aldrig.
//   - Med `appSlug`: kun skoler, hvor appen er slået til i Console (entitlement).
import { parseOrgMetadata, toOrgMetadata } from "./org-metadata";

export interface SwitcherOrgRow {
  id: string;
  name: string;
  slug?: string | null;
  metadata?: unknown;
}

export interface SwitcherOrgOptions {
  /** Platformens superadmin (isPlatformSuperadmin). */
  superadmin: boolean;
  /** Skoler, brugeren er medlem af. */
  memberOrgIds: Iterable<string>;
  /** Consoles admin-team (SIMULANT_ADMIN_TEAM_ID); vises aldrig som skole. */
  adminTeamId?: string | null;
  /** Kun skoler med denne app slået til i Console. */
  appSlug?: string;
}

function metaOf(row: SwitcherOrgRow) {
  return typeof row.metadata === "string" || row.metadata == null
    ? parseOrgMetadata((row.metadata as string | null | undefined) ?? null)
    : toOrgMetadata(row.metadata);
}

/** Må brugeren vælge netop denne skole? (Samme regel som switcherOrgs, for én skole.) */
export function canSwitchToOrg(row: SwitcherOrgRow, opts: SwitcherOrgOptions): boolean {
  if (opts.adminTeamId && row.id === opts.adminTeamId) return false;
  const meta = metaOf(row);
  if (meta.archived) return false;
  if (opts.appSlug && !(Array.isArray(meta.entitlements) && meta.entitlements.includes(opts.appSlug))) return false;
  if (opts.superadmin) return true;
  for (const id of opts.memberOrgIds) if (id === row.id) return true;
  return false;
}

/** Skolevælgerens skoler, sorteret efter navn (dansk). */
export function switcherOrgs<T extends SwitcherOrgRow>(rows: readonly T[], opts: SwitcherOrgOptions): T[] {
  const members = new Set(opts.memberOrgIds);
  const o = { ...opts, memberOrgIds: members };
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return opts.superadmin || members.has(r.id) ? canSwitchToOrg(r, o) : false;
    })
    .sort((a, b) => a.name.localeCompare(b.name, "da"));
}
