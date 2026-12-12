import { betterAuth } from "better-auth";
import { requireAuthSecret } from "./auth-secret";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization, admin, jwt, emailOTP, magicLink } from "better-auth/plugins";
import { bannedUserMessage } from "./ban-message";
import type { Jwk } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { passkey } from "@better-auth/passkey";
import { oauthProvider } from "@better-auth/oauth-provider";
import { asc, eq, and, isNull } from "drizzle-orm";
import { db } from "./db";
import { member, session as sessionTable } from "./schema";
import {
  ac,
  superadmin,
  workspace_admin,
  student_manager,
  student,
} from "./permissions";
import { recordAuthEvent, mapEndpointToEvent, extractIp } from "./audit";
import { AUTH_RATE_LIMIT_RULES } from "./rate-limit";
import { normalizeDisplayName } from "./profile-validation";
import { resolveSimulantRoleClaim } from "./oauth-role-claims";
import { scopedIdTokenProfile } from "./id-token-profile";
import { viewAsPlugin } from "./view-as-plugin";
import { isSuperadmin, superadminOrgsPlugin } from "./superadmin-orgs-plugin";

/**
 * Single source of truth for which origins the auth host trusts.
 *
 * Better-Auth consumes this as its `trustedOrigins` for CSRF/origin
 * validation. It is ALSO the allowlist that the login app's
 * /api/auth/[...all] route reflects into `Access-Control-Allow-Origin`
 * for cross-origin browser fetches (get-session, organization/list,
 * …) and that simulant-console's stack.json route reflects for the
 * app-rail sidebar. Exported so those CORS allowlists cannot drift
 * from this list. Add a new subdomain here ONCE and all three honour it.
 */
export const trustedOrigins = [
  "https://simulant.shop",
  "https://console.simulant.shop",
  "https://login.simulant.shop",
  "https://my.simulant.shop",
  "https://nordbank.simulant.shop",
  "https://skat.simulant.shop",
  "https://expense.simulant.shop",
  "https://klaviyo.simulant.shop",
  "https://teachbase.simulant.shop",
  "https://shipping.simulant.shop",
  "https://virk.simulant.shop",
  "https://simdesk.simulant.shop",
  "https://salary.simulant.shop",
  "https://nemrefusion.simulant.shop",
  "https://simsign.simulant.shop",
  "https://contracts.simulant.shop",
  "https://forsikring.simulant.shop",
  "https://efforsikring.simulant.shop",
  "https://manual.simulant.shop",
  "https://task.simulant.shop",
  "https://tasks.simulant.shop",
  "https://admin.forhandler.shop",
];

/**
 * In-memory JWKS cache. See the jwt() plugin config below for the full
 * incident write-up. Short version: the jwt plugin re-SELECTs the entire
 * `jwks` table on every sign/verify, and the signing key(s) are
 * effectively static (Better-Auth only writes here on first boot or a
 * manual rotation). So read the table once and serve everything else
 * from memory.
 *
 * Guard: never cache an empty result. On a fresh DB the key row is
 * created moments after the first read, and a cached `[]` would wedge
 * token signing for the whole TTL.
 */
let jwksCache: { rows: Jwk[]; at: number } | null = null;
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 min — long enough to kill the flood, short enough that a manual key rotation propagates fast.

async function ensureActiveOrganizationOnSession(
  current:
    | {
        user?: { id?: string | null } | null;
        session?: { id?: string | null; activeOrganizationId?: string | null } | null;
      }
    | null
    | undefined,
): Promise<string | null> {
  const userId = current?.user?.id;
  const currentSession = current?.session;
  const sessionId = currentSession?.id;
  const activeOrganizationId = currentSession?.activeOrganizationId ?? null;
  if (!userId || !sessionId) return activeOrganizationId;
  if (activeOrganizationId) return activeOrganizationId;

  const [firstMembership] = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id))
    .limit(1);

  const organizationId = firstMembership?.organizationId ?? null;
  if (!organizationId) return null;

  await db
    .update(sessionTable)
    .set({ activeOrganizationId: organizationId })
    .where(
      and(
        eq(sessionTable.id, sessionId),
        eq(sessionTable.userId, userId),
        isNull(sessionTable.activeOrganizationId),
      ),
    );

  currentSession.activeOrganizationId = organizationId;
  return organizationId;
}

async function getFirstOrganizationIdForUser(userId: string): Promise<string | null> {
  const [firstMembership] = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id))
    .limit(1);

  return firstMembership?.organizationId ?? null;
}

async function ensureActiveOrganizationOnCreatedSession(createdSession: {
  id?: string | null;
  userId?: string | null;
  activeOrganizationId?: string | null;
}): Promise<string | null> {
  if (createdSession.activeOrganizationId) return createdSession.activeOrganizationId;
  if (!createdSession.id || !createdSession.userId) return null;

  const organizationId = await getFirstOrganizationIdForUser(createdSession.userId);
  if (!organizationId) return null;

  await db
    .update(sessionTable)
    .set({ activeOrganizationId: organizationId })
    .where(
      and(
        eq(sessionTable.id, createdSession.id),
        eq(sessionTable.userId, createdSession.userId),
        isNull(sessionTable.activeOrganizationId),
      ),
    );

  createdSession.activeOrganizationId = organizationId;
  return organizationId;
}

/** Platformens superadmin (superadmin i Consoles admin-team), samme regel som isPlatformSuperadmin i server.ts. */
async function isPlatformAdmin(user: { id?: string } | undefined): Promise<boolean> {
  return !!user?.id && (await isSuperadmin(user.id));
}

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "sqlite" }),

  // OIDC provider plugin needs /token disabled in favor of /oauth2/token
  // (see better-auth oidc-provider docs). PrestaShop module fetches
  // tokens from /api/auth/oauth2/token after this swap.
  disabledPaths: ["/token"],

  secret: requireAuthSecret(),
  baseURL: process.env.BETTER_AUTH_URL!,

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: false,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const { sendPasswordReset } = await import("./email");
      await sendPasswordReset({ to: user.email, name: user.name, url });
    },
  },

  /** Email verification flow. Defaults are off (requireEmailVerification
   *  is false above) but admin-created users can still trigger it via
   *  api.sendVerificationEmail; wiring our Danish template here means
   *  the upstream English fallback never fires. */
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      const { sendVerificationEmail } = await import("./email");
      await sendVerificationEmail({ to: user.email, name: user.name, url });
    },
  },

  trustedOrigins,

  /**
   * Session cookie cache. Without this, every consumer app's
   * `auth.api.getSession()` (called per server-rendered request across
   * 22 trusted origins) hits the libsql DB for a SELECT on `session`
   * + `user`. With cookieCache on, Better-Auth signs the resolved
   * session into the cookie for `maxAge` seconds and reads it back
   * from there — no DB round-trip until the cookie expires. 5 min is
   * short enough that role/ban changes propagate quickly, long enough
   * to absorb normal navigation bursts.
   */
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
    /**
     * Don't roll session expiry forward on use. Default behaviour is
     * to UPDATE the session row every `updateAge` (1 day) so the
     * session slides forward; libsql's slow-query log showed those
     * UPDATEs running 2–5 s each across the fleet. With this flag
     * sessions expire at the fixed `expiresIn` from sign-in (7 days
     * by default), and re-auth is cheap given we have passkeys +
     * magic-link + email-OTP wired up. Removes the write entirely.
     */
    disableSessionRefresh: true,
  },

  /**
   * App-layer rate limiting (defends the auth API against credential
   * stuffing + reset-email DoS). Cloudflare or another edge WAF should
   * sit in front of this for real DDoS protection — but these limits
   * trip even when the edge is bypassed (e.g. internal traffic).
   */
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: AUTH_RATE_LIMIT_RULES,
  },

  databaseHooks: {
    user: {
      create: {
        async before(user) {
          try {
            return { data: { ...user, name: normalizeDisplayName(user.name) } };
          } catch (error) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_DISPLAY_NAME",
              message: error instanceof Error ? error.message : "Invalid name",
            });
          }
        },
      },
      update: {
        async before(user) {
          if (user.name === undefined) return;
          try {
            return { data: { ...user, name: normalizeDisplayName(user.name) } };
          } catch (error) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_DISPLAY_NAME",
              message: error instanceof Error ? error.message : "Invalid name",
            });
          }
        },
      },
    },
    session: {
      create: {
        async before(session) {
          if (session.activeOrganizationId || !session.userId) return;
          const organizationId = await getFirstOrganizationIdForUser(session.userId);
          if (!organizationId) return;
          return {
            data: {
              ...session,
              activeOrganizationId: organizationId,
            },
          };
        },
        async after(session) {
          await ensureActiveOrganizationOnCreatedSession(session).catch((err) => {
            console.error("[auth] failed to set default active organization on created session:", err);
          });
        },
      },
    },
  },

  /**
   * Audit logging — every interesting auth endpoint emits a row in the
   * auth_event table. Console's /audit page reads from this table and
   * console's own consoleAudit table, merged into one timeline.
   *
   * The insert is intentionally NOT awaited. Auditing is observational
   * — the user's response shouldn't wait on a libsql round-trip to log
   * what just happened. recordAuthEvent already swallows its own
   * errors; the outer .catch here is belt-and-suspenders for anything
   * synchronous that escapes the inner try/catch.
   */
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      const status = ctx.context.returned instanceof Response
        ? ctx.context.returned.status
        : 200;
      const event = mapEndpointToEvent(ctx.path, status);
      const headerList = ctx.headers ?? new Headers();
      const session = ctx.context.session ?? null;
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const organizationId = await ensureActiveOrganizationOnSession(session).catch((err) => {
        console.error("[auth] failed to set default active organization:", err);
        return session?.session?.activeOrganizationId ?? null;
      });
      if (!event) return;

      void recordAuthEvent({
        action: event.action,
        outcome: event.outcome,
        userId: session?.user?.id ?? (typeof body.userId === "string" ? body.userId : null),
        userEmail: session?.user?.email ?? (typeof body.email === "string" ? body.email : null),
        organizationId:
          (typeof body.organizationId === "string" ? body.organizationId : null) ??
          organizationId ??
          null,
        actorUserId: session?.user?.id ?? null,
        actorEmail: session?.user?.email ?? null,
        endpoint: ctx.path,
        ipAddress: extractIp(headerList),
        userAgent: headerList.get("user-agent"),
        metadata: {
          status,
          // Drop sensitive fields from the body before logging.
          ...(typeof body.role === "string" ? { role: body.role } : {}),
          ...(typeof body.banReason === "string" ? { banReason: body.banReason } : {}),
        },
      }).catch((err) => {
        console.error("[audit] unhandled error in recordAuthEvent:", err);
      });
    }),
  },

  advanced: {
    crossSubDomainCookies: {
      enabled: true,
      domain: ".simulant.shop",
    },
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: true,
      httpOnly: true,
    },
  },

  plugins: [
    organization({
      ac,
      roles: { superadmin, workspace_admin, student_manager, student },
      allowUserToCreateOrganization: false,
      organizationLimit: 50,
      membershipLimit: 5000,
      // Invitationslinket virker i 7 dage (Better-Auths standard er 48 timer).
      invitationExpiresIn: 7 * 24 * 60 * 60,
      /** Org-invite mailer. Without this the plugin creates the
       *  invitation row but no email goes out — easy way to ghost
       *  invitees. Ours is Danish-localised. */
      sendInvitationEmail: async ({ id, email, organization, inviter, role }) => {
        const { sendOrgInvitation } = await import("./email");
        const { invitationUrl } = await import("./public-url");
        const inviteUrl = invitationUrl(id);
        await sendOrgInvitation({
          to: email,
          inviterName: inviter.user.name,
          orgName: organization.name,
          role: String(role),
          url: inviteUrl,
        });
      },
    }),
    admin({
      defaultRole: "user",
      adminRoles: ["admin"],
      // Login-siden viser serverens tekst for BANNED_USER (fx deaktiveret efter 90 dages inaktivitet).
      bannedUserMessage: (u: { banReason?: string | null }) => bannedUserMessage(u.banReason),
    }),
    /**
     * JWT plugin — issues the signing key used by the OIDC/OAuth token
     * endpoint and publishes the public JWKS at /api/auth/jwks.
     *
     * ⚠️ CPU INCIDENT FIX (2026-06). Two settings here, both load-shedding:
     *
     * 1. `disableSettingJwtHeader: true`
     *    By default this plugin runs an `after` hook on EVERY /get-session
     *    call that signs a fresh JWT and attaches it as a `set-auth-jwt`
     *    response header. Signing re-reads the whole `jwks` table from
     *    libsql each time. Across 22 server-rendered consumer apps calling
     *    getSession per request, that single
     *      select ... from "jwks" limit ?
     *    became ~all of libsql's query volume (~1.5M queries), pinning CPU
     *    >500% and triggering a healthcheck-timeout → SIGTERM → restart
     *    spiral. cookieCache does NOT save us here — it resolves the
     *    session from the cookie, but this after-hook still fires and
     *    still reads jwks.
     *
     *    We do not consume `set-auth-jwt` anywhere: downstream services
     *    authenticate through the OIDC/OAuth token endpoint (oauthProvider
     *    below), not this header. If a consumer ever needs a session-bound
     *    JWT, it can call POST /api/auth/token explicitly. So turning the
     *    header off is free here — BUT if any consumer app reads
     *    `set-auth-jwt`, re-enable this and rely on the cache below alone.
     *
     * 2. `adapter.getJwks` → getCachedJwks
     *    Belt-and-suspenders: even the remaining, legitimate JWKS reads
     *    (the public /jwks endpoint that consumers hit to verify tokens,
     *    and OAuth token signing) are served from a 10-minute in-memory
     *    cache instead of round-tripping libsql every time.
     */
    jwt({
      disableSettingJwtHeader: true,
      adapter: {
        getJwks: async (ctx) => {
          const now = Date.now();
          if (jwksCache && now - jwksCache.at < JWKS_CACHE_TTL_MS) {
            return jwksCache.rows;
          }
          const rows = (await ctx.context.adapter.findMany({
            model: "jwks",
          })) as Jwk[];
          if (rows.length > 0) jwksCache = { rows, at: now };
          return rows;
        },
      },
    }),
    oauthProvider({
      loginPage: "/auth/sign-in",
      consentPage: "/auth/consent",
      // Attach the user's membership role (for the school that owns this
      // OAuth client) to the id_token as `simulant_role`. The PrestaShop
      // bm_simulant_betterauth module reads it to map console roles to PS
      // employee profiles (superadmin → SuperAdmin, workspace_admin → teacher
      // profile, others → student profile). A platform superadmin (Console's
      // admin team) is "superadmin" in every school they are a member of
      // (effectiveShopRole; simulant-login's /api/shop-access uses the same
      // rule). The owning org is carried on the client metadata as
      // `organizationId` (set by the console when it provisions the client).
      // No org on the client, or the user isn't a member → no claim, and the
      // module falls back to its non-role default behaviour.
      customIdTokenClaims: async ({ user, metadata, scopes }) => {
        const role = await resolveSimulantRoleClaim(user?.id, metadata, async (userId, orgId) => {
          const [m] = await db
            .select({ role: member.role })
            .from(member)
            .where(
              and(eq(member.userId, userId), eq(member.organizationId, orgId)),
            )
            .limit(1);
          return m?.role ?? null;
        }, async (userId) => {
          const teamId = process.env.SIMULANT_ADMIN_TEAM_ID;
          if (!teamId) return false;
          const [admin] = await db
            .select({ id: member.id })
            .from(member)
            .where(
              and(
                eq(member.userId, userId),
                eq(member.organizationId, teamId),
                eq(member.role, "superadmin"),
              ),
            )
            .limit(1);
          return !!admin;
        });
        return { ...scopedIdTokenProfile(user, scopes), ...role };
      },
      // OAuth-klienter oprettes kun af Console (direkte i databasen). Uden disse to ville enhver
      // indlogget bruger (fx en elev) kunne oprette en klient med eget navn og redirect og bruge
      // login-sidens samtykke til phishing. Kun platformens superadmin må via HTTP.
      clientPrivileges: async ({ user }) => isPlatformAdmin(user),
      resourcePrivileges: async ({ user }) => isPlatformAdmin(user),
      // Issuer + endpoints derive from BETTER_AUTH_URL automatically.
      // PrestaShop's stackauthadmin module uses these to validate tokens.
    }),
    /**
     * 6-digit email OTP — alternative sign-in path. The user enters
     * their email, we send a code, they paste it back. No password
     * required for the user to remember; same login surface for
     * student + workspace_admin alike.
     *
     * Use cases this unblocks:
     *   - First-time login for demo signups (no password yet, but
     *     they have email access)
     *   - Forgot-password recovery without going through the reset
     *     flow (faster + no link rot)
     *   - Students whose schools don't have a password manager
     */
    emailOTP({
      sendVerificationOTP: async ({ email, otp, type }) => {
        const { sendOTPCode } = await import("./email");
        await sendOTPCode({ to: email, code: otp, type });
      },
      otpLength: 6,
      expiresIn: 10 * 60, // 10 minutes
      // Don't try to also use this for primary sign-in flow if a
      // password exists — let the user pick. UI surfaces both.
      disableSignUp: true,
    }),
    /** Email magic link — passwordless sign-in via a one-shot link.
     *  Click the link, you're signed in. Uses the existing `verification`
     *  table for token storage; no new schema needed. */
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        const { sendMagicLink } = await import("./email");
        await sendMagicLink({ to: email, url });
      },
      expiresIn: 10 * 60, // 10 minutes
      disableSignUp: true,
    }),
    /** WebAuthn passkeys (Touch ID, Face ID, hardware keys). The
     *  `passkey` table in our schema stores credential metadata; the
     *  plugin handles attestation/assertion ceremonies via the
     *  webauthn endpoints under /api/auth/passkey/*.
     *
     *  rpID = bare host the user sees in the browser prompt.
     *  rpName = friendly app name shown next to the platform's prompt. */
    passkey({
      rpID:
        process.env.BETTER_AUTH_PASSKEY_RPID ??
        // Default to the apex so credentials can be re-used across
        // *.simulant.shop subdomains. WebAuthn matches by RP ID, not
        // origin — so a passkey registered on console.simulant.shop
        // can also be used to sign into nordbank.simulant.shop.
        "simulant.shop",
      rpName: "Simulant",
    }),
    /** "Vis som rolle" for superadmins (GET/POST /api/auth/view-as). Se docs/view-as.md. */
    viewAsPlugin(),
    /** Superadmins kan vælge alle skoler (organization/list + set-active). Se superadmin-orgs-plugin.ts. */
    superadminOrgsPlugin(),
  ],
});

export type Auth = typeof auth;
export type Session = typeof auth.$Infer.Session;
