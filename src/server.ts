import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "./auth";
import type { Session } from "./auth";
import { db, schema } from "./db";
import { parseOrgMetadata, type OrgMetadata } from "./org-metadata";
import { switcherOrgs } from "./org-access";

/**
 * Shared server-side session + workspace resolution for every consumer app.
 *
 * Before this module, each of the ~16 Simulant apps reimplemented the same
 * three things in its own `lib/auth.ts` / `current-workspace.ts` / `scope.ts`:
 *
 *   1. `getSession()` wrapped in a `.catch` so a transient auth-DB blip
 *      degrades to "signed out" instead of 500ing the page ("Virk pattern").
 *   2. Resolve the active org from `session.activeOrganizationId`, falling
 *      back to the user's FIRST membership when it is null (it IS null until
 *      the client calls `organization.setActive()` — so without the fallback,
 *      freshly-signed-in users resolve to "no workspace"). This exact bug was
 *      patched one app at a time in NemRefusion and SimSign.
 *   3. Parse `organization.metadata` JSON without throwing, and check an
 *      app entitlement slug inside it.
 *
 * Each independent reimplementation was a chance to forget one of those
 * guards. Centralising them here means one fix, fleet-wide, forever.
 *
 * NOTE: this module takes an already-resolved `Headers` object rather than
 * importing `next/headers`, so `@simulant/auth` stays free of a `next`
 * dependency (consumers pass `await headers()`).
 */

export type SafeSession = Session | null;

/**
 * `getSession()` that never throws. A transient auth-DB blip (sqld restart,
 * 401 storm, network hiccup) while resolving the session in a render path must
 * never 500 the page — degrade to "signed out", the same coherent outcome as a
 * genuinely expired session. Callers that gate on auth should treat `null` as
 * unauthenticated.
 */
export async function getSafeSession(headers: Headers): Promise<SafeSession> {
  try {
    return await auth.api.getSession({ headers, query: { disableCookieCache: true } });
  } catch (err) {
    console.error(
      "[@simulant/auth] getSession failed; treating request as signed-out:",
      err,
    );
    return null;
  }
}

export { parseOrgMetadata, toOrgMetadata } from "./org-metadata";
export type { OrgMetadata } from "./org-metadata";
export * from "./company";

/** Whether a school has a given app turned on in console (entitlement slug). */
export function orgHasEntitlement(meta: OrgMetadata, slug: string): boolean {
  return !meta.archived && Array.isArray(meta.entitlements) && meta.entitlements.includes(slug);
}

export interface ResolvedOrg {
  id: string;
  name: string;
  slug: string | null;
  metadata: OrgMetadata;
}

type RawOrgRow = {
  id: string;
  name: string;
  slug: string | null;
  metadata: string | null;
};

const ORG_COLUMNS = {
  id: schema.organization.id,
  name: schema.organization.name,
  slug: schema.organization.slug,
  metadata: schema.organization.metadata,
} as const;

async function selectOrgById(userId: string, orgId: string): Promise<RawOrgRow | null> {
  const rows = (await db
    .select(ORG_COLUMNS)
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
    .where(and(eq(schema.member.userId, userId), eq(schema.member.organizationId, orgId)))
    .limit(1)) as RawOrgRow[];
  return rows[0] ?? null;
}

async function selectOrgByIdUnscoped(orgId: string): Promise<RawOrgRow | null> {
  const rows = (await db
    .select(ORG_COLUMNS)
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1)) as RawOrgRow[];
  return rows[0] ?? null;
}

async function selectFirstMembershipOrg(
  userId: string,
): Promise<RawOrgRow | null> {
  const rows = (await db
    .select(ORG_COLUMNS)
    .from(schema.member)
    .innerJoin(
      schema.organization,
      eq(schema.member.organizationId, schema.organization.id),
    )
    .where(eq(schema.member.userId, userId))
    .orderBy(asc(schema.member.createdAt), asc(schema.member.id))
    .limit(1)) as RawOrgRow[];
  return rows[0] ?? null;
}

/**
 * Resolve the active organization id for a user: `activeOrganizationId` when
 * set, else the user's FIRST membership. Returns `null` when the user belongs
 * to no org, or on any DB error (caller degrades gracefully).
 */
export async function resolveActiveOrgId(
  userId: string,
  activeOrganizationId: string | null | undefined,
): Promise<string | null> {
  return (await resolveActiveOrg(userId, activeOrganizationId))?.id ?? null;
}

/**
 * Resolve the full active organization (active-or-first-membership) with parsed
 * metadata. DB errors degrade to `null`. When `activeOrganizationId` points at
 * a readable org it wins; otherwise the user's first membership is used.
 */
export async function resolveActiveOrg(
  userId: string,
  activeOrganizationId: string | null | undefined,
): Promise<ResolvedOrg | null> {
  try {
    let org: RawOrgRow | null = null;
    if (activeOrganizationId) {
      org = await selectOrgById(userId, activeOrganizationId);
      // Platformens superadmin kan have valgt en skole uden medlemskab (se superadmin-orgs-plugin.ts).
      if (!org && activeOrganizationId !== process.env.SIMULANT_ADMIN_TEAM_ID && (await isPlatformSuperadmin(userId))) {
        org = await selectOrgByIdUnscoped(activeOrganizationId);
      }
    } else org = await selectFirstMembershipOrg(userId);
    if (!org || parseOrgMetadata(org.metadata).archived) return null;
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      metadata: parseOrgMetadata(org.metadata),
    };
  } catch (err) {
    console.error("[@simulant/auth] resolveActiveOrg failed:", err);
    return null;
  }
}

export interface ResolvedWorkspace {
  /** The signed-in user, or `null` when unauthenticated. */
  user: { id: string; name: string; email: string } | null;
  /** The resolved active org (active-or-first-membership), or `null`. */
  org: ResolvedOrg | null;
  /** True when there is no usable session. */
  unauthenticated: boolean;
  /**
   * When an `appSlug` is supplied: true iff the resolved org carries that
   * entitlement. Always true when no `appSlug` is requested. When false, the
   * caller should render its "no workspace / not entitled" UX.
   */
  entitled: boolean;
}

/**
 * One call that captures the whole "who am I + which workspace" dance every
 * app reimplements: safe session fetch + active-or-first-membership org +
 * parsed metadata + optional entitlement gate. Never throws.
 */
export async function resolveWorkspace(opts: {
  headers: Headers;
  appSlug?: string;
}): Promise<ResolvedWorkspace> {
  const session = await getSafeSession(opts.headers);
  if (!session?.user) {
    return { user: null, org: null, unauthenticated: true, entitled: false };
  }
  const user = {
    id: session.user.id,
    name: session.user.name ?? session.user.email ?? "Bruger",
    email: session.user.email ?? "",
  };
  const org = await resolveActiveOrg(
    user.id,
    session.session.activeOrganizationId ?? null,
  );
  const entitled =
    !opts.appSlug || (org != null && orgHasEntitlement(org.metadata, opts.appSlug));
  return { user, org, unauthenticated: false, entitled };
}

/** Global authority comes only from Console's canonical admin membership. */
export async function isPlatformSuperadmin(userId: string): Promise<boolean> {
  const teamId = process.env.SIMULANT_ADMIN_TEAM_ID;
  if (!teamId || !userId) return false;
  try {
    const [member] = await db.select({ id: schema.member.id }).from(schema.member).where(and(
      eq(schema.member.userId, userId), eq(schema.member.organizationId, teamId),
      eq(schema.member.role, "superadmin"),
    )).limit(1);
    return !!member;
  } catch { return false; }
}

export { canSwitchToOrg, switcherOrgs } from "./org-access";
export type { SwitcherOrgRow, SwitcherOrgOptions } from "./org-access";

/**
 * Skolerne til en skolevælger: platformens superadmin får alle skoler, alle andre deres medlemskaber.
 * Arkiverede skoler og admin-teamet er altid væk; med `appSlug` kun skoler med appen slået til i Console.
 * Sorteret efter navn. Databasefejl giver en tom liste (kalderen viser blot den aktuelle skole).
 */
export async function listSwitcherOrgs(userId: string, opts: { appSlug?: string } = {}): Promise<ResolvedOrg[]> {
  try {
    const superadmin = await isPlatformSuperadmin(userId);
    const memberRows = (await db
      .select(ORG_COLUMNS)
      .from(schema.member)
      .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
      .where(eq(schema.member.userId, userId))) as RawOrgRow[];
    const rows = superadmin ? ((await db.select(ORG_COLUMNS).from(schema.organization)) as RawOrgRow[]) : memberRows;
    return switcherOrgs(rows, {
      superadmin,
      memberOrgIds: memberRows.map((r) => r.id),
      adminTeamId: process.env.SIMULANT_ADMIN_TEAM_ID,
      appSlug: opts.appSlug,
    }).map((o) => ({ id: o.id, name: o.name, slug: o.slug, metadata: parseOrgMetadata(o.metadata) }));
  } catch (err) {
    console.error("[@simulant/auth] listSwitcherOrgs failed:", err);
    return [];
  }
}

/** Same school role rule as the OAuth ID token (see oauth-role-claims.ts). */
export { effectiveShopRole } from "./oauth-role-claims";

/** Fælles onboarding-fremdrift (tabellen onboarding_progress); se onboarding-server.ts. */
export {
  getOnboarding,
  getOnboardingForUsers,
  markSystemStarted,
  markSystemCompleted,
  markSystemClosed,
} from "./onboarding-server";
export * from "./onboarding";

/** "Vis som rolle" for superadmins; se view-as-server.ts og docs/view-as.md. */
export { getViewAs, getEffectiveRole, isViewingAs, getAppViewAs } from "./view-as-server";
export type { ViewAsState, ViewAsSessionLike, AppViewAs } from "./view-as-server";
