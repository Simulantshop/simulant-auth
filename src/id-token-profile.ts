/** Preserve the first-party shop ID-token contract across Better Auth 1.7.
 * Values come only from the authenticated user and require the granted scope.
 * Protocol claims (issuer, subject, audience, nonce and expiry) stay upstream.
 */
export function scopedIdTokenProfile(
  user: { email: string; emailVerified: boolean; name: string; image?: string | null },
  scopes: string[],
): Record<string, unknown> {
  return {
    ...(scopes.includes("email")
      ? { email: user.email, email_verified: user.emailVerified === true }
      : {}),
    ...(scopes.includes("profile")
      ? { name: user.name, ...(user.image ? { picture: user.image } : {}) }
      : {}),
  };
}
