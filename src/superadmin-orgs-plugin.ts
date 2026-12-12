import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, eq } from "drizzle-orm";
import { db, schema } from "./db";
import { canSwitchToOrg } from "./org-access";

/**
 * Platformens superadmin kan vælge alle skoler i alle apps (samme regel som Console og Simulishop).
 * Serves af login.simulant.shop under /api/auth:
 *
 *   GET  /organization/list        superadmin: alle ikke-arkiverede skoler (+ egne medlemskaber); andre: uændret.
 *   POST /organization/set-active  superadmin uden medlemskab: skolen sættes aktiv (ellers afviser better-auth
 *                                  med "not a member"); alle andre går den normale vej (medlemskab kræves).
 *
 * Superadmin = superadmin i Consoles admin-team (SIMULANT_ADMIN_TEAM_ID), slået op i databasen ved hvert kald.
 */

export async function isSuperadmin(userId: string): Promise<boolean> {
  const teamId = process.env.SIMULANT_ADMIN_TEAM_ID;
  if (!teamId || !userId) return false;
  try {
    const [row] = await db
      .select({ id: schema.member.id })
      .from(schema.member)
      .where(and(eq(schema.member.userId, userId), eq(schema.member.organizationId, teamId), eq(schema.member.role, "superadmin")))
      .limit(1);
    return !!row;
  } catch {
    return false;
  }
}

async function isMember(userId: string, organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.member.id })
    .from(schema.member)
    .where(and(eq(schema.member.userId, userId), eq(schema.member.organizationId, organizationId)))
    .limit(1);
  return !!row;
}

type OrgOut = { id: string; name: string; slug: string; logo?: string | null; createdAt: Date; metadata?: unknown };

export const superadminOrgsPlugin = () =>
  ({
    id: "simulant-superadmin-orgs",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/organization/set-active",
          handler: createAuthMiddleware(async (ctx) => {
            const body = (ctx.body ?? {}) as { organizationId?: unknown; organizationSlug?: unknown };
            const orgId = typeof body.organizationId === "string" ? body.organizationId : null;
            const orgSlug = typeof body.organizationSlug === "string" ? body.organizationSlug : null;
            if (!orgId && !orgSlug) return;
            const current = await getSessionFromCtx(ctx).catch(() => null);
            if (!current?.user) return;
            const [org] = await db
              .select()
              .from(schema.organization)
              .where(orgId ? eq(schema.organization.id, orgId) : eq(schema.organization.slug, orgSlug!))
              .limit(1);
            // Medlemmer og ukendte skoler: better-auth's egen vej (samme svar og fejl som før).
            if (!org || (await isMember(current.user.id, org.id))) return;
            if (!(await isSuperadmin(current.user.id))) return;
            if (!canSwitchToOrg(org, { superadmin: true, memberOrgIds: [], adminTeamId: process.env.SIMULANT_ADMIN_TEAM_ID })) return;
            const updated = await ctx.context.internalAdapter.updateSession(current.session.token, { activeOrganizationId: org.id });
            if (updated) await setSessionCookie(ctx, { session: updated, user: current.user });
            return ctx.json(org as OrgOut);
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === "/organization/list",
          handler: createAuthMiddleware(async (ctx) => {
            const returned = ctx.context.returned;
            if (!Array.isArray(returned)) return;
            const current = ctx.context.session ?? (await getSessionFromCtx(ctx).catch(() => null));
            if (!current?.user || !(await isSuperadmin(current.user.id))) return;
            const own = returned as OrgOut[];
            const ownIds = new Set(own.map((o) => o.id));
            const rows = await db.select().from(schema.organization);
            const extra = rows.filter(
              (o) => !ownIds.has(o.id) && canSwitchToOrg(o, { superadmin: true, memberOrgIds: [], adminTeamId: process.env.SIMULANT_ADMIN_TEAM_ID }),
            );
            return ctx.json([...own, ...(extra as OrgOut[])]);
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
