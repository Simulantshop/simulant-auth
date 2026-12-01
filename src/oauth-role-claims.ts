export type OAuthClientMetadata = Record<string, unknown> | null | undefined;

type RoleLookup = (
  userId: string,
  organizationId: string,
) => Promise<string | null | undefined>;

type PlatformSuperadminLookup = (userId: string) => Promise<boolean>;

/**
 * The school role a shop should apply. A platform superadmin (superadmin in
 * Console's admin team) who is workspace_admin in a school (Console adds the
 * creator of a school that way) is "superadmin" there. A deliberately lower
 * membership (student, student_manager, e.g. to test the student view) is
 * kept. Non-members get nothing here; callers decide.
 * Used for both the OAuth ID token and /api/shop-access in simulant-login, so
 * the shop sees the same role at login and on every live check.
 */
export function effectiveShopRole(
  membershipRole: string | null | undefined,
  isPlatformSuperadmin: boolean,
): string | null {
  if (!membershipRole) return null;
  return isPlatformSuperadmin && membershipRole === "workspace_admin" ? "superadmin" : membershipRole;
}

/**
 * Resolve the tenant-specific role embedded in a Simulant OAuth ID token.
 *
 * The OAuth client owns the organization boundary. Missing/invalid client
 * metadata, a missing user, an absent membership or a lookup failure must all
 * fail closed and emit no role claim. A failing platform-superadmin lookup
 * keeps the membership role (never more privilege than the membership).
 */
export async function resolveSimulantRoleClaim(
  userId: string | null | undefined,
  metadata: OAuthClientMetadata,
  lookupRole: RoleLookup,
  lookupPlatformSuperadmin?: PlatformSuperadminLookup,
): Promise<{ simulant_role?: string }> {
  const organizationId =
    metadata && typeof metadata.organizationId === "string"
      ? metadata.organizationId
      : null;

  if (!userId || !organizationId) return {};

  let role: string | null | undefined;
  try {
    role = await lookupRole(userId, organizationId);
  } catch {
    return {};
  }
  if (!role) return {};
  let platform = false;
  if (lookupPlatformSuperadmin) {
    try {
      platform = await lookupPlatformSuperadmin(userId);
    } catch {
      platform = false;
    }
  }
  const effective = effectiveShopRole(role, platform);
  return effective ? { simulant_role: effective } : {};
}
