import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { extractIp, recordAuthEvent } from "./audit";
import { isSuperadminForViewAs, readViewAs, writeViewAs } from "./view-as-server";
import { VIEW_AS_COOKIE, parseViewAsBody, type ViewAsRole } from "./view-as-logic";

/**
 * Better-Auth-plugin til "Vis som rolle". Serves af login.simulant.shop under /api/auth:
 *
 *   GET  /api/auth/view-as   → { canViewAs: true, viewAsRole }   (401 uden session, 403 for andre)
 *   POST /api/auth/view-as   body { role: "workspace_admin" | "student_manager" | "student" | null }
 *
 * Kun en rigtig superadmin (member.role 'superadmin' i en skole eller user.role 'admin', tjekket i
 * databasen ved hvert kald) kan vælge. Hvert skift logges i auth_event som `auth.view_as.changed`
 * (hvem, fra, til, skole, tid). Visningen gemmes på sessionen (tabellen view_as) og gælder derfor i
 * alle apps med det samme via den fælles session-cookie; en lille hint-cookie fortæller apps, at
 * de skal slå den op (uden hint koster det ingen databaseopslag).
 */

const COOKIE_MAX_AGE = 7 * 24 * 60 * 60; // Som sessionens levetid; rækken forsvinder med sessionen.

function notReady(err: unknown): never {
  console.error("[@simulant/auth] view-as: databasefejl:", err instanceof Error ? err.message : String(err));
  throw APIError.fromStatus("SERVICE_UNAVAILABLE", {
    message: "Vis som rolle er ikke klar lige nu. Prøv igen om lidt.",
    code: "VIEW_AS_UNAVAILABLE",
  });
}

async function requireSuperadmin(user: { id: string; role?: string | null }): Promise<void> {
  let ok = false;
  try {
    ok = await isSuperadminForViewAs(user.id, { userRole: user.role ?? null, fresh: true });
  } catch (err) {
    notReady(err);
  }
  if (!ok) {
    throw APIError.fromStatus("FORBIDDEN", {
      message: "Kun superadmins kan se Simulant som en anden rolle.",
      code: "VIEW_AS_FORBIDDEN",
    });
  }
}

export const viewAsPlugin = () =>
  ({
    id: "simulant-view-as",
    endpoints: {
      getViewAs: createAuthEndpoint(
        "/view-as",
        { method: "GET", use: [sessionMiddleware] },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          await requireSuperadmin(user as { id: string; role?: string | null });
          const row = await readViewAs(session.id);
          return ctx.json({ canViewAs: true, viewAsRole: row && row.userId === user.id ? row.role : null });
        },
      ),
      setViewAs: createAuthEndpoint(
        "/view-as",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          await requireSuperadmin(user as { id: string; role?: string | null });
          const parsed = parseViewAsBody(ctx.body);
          if (!parsed.ok) throw APIError.fromStatus("BAD_REQUEST", { message: parsed.error, code: "VIEW_AS_INVALID" });

          const before = await readViewAs(session.id);
          const from: ViewAsRole | null = before && before.userId === user.id ? before.role : null;
          const to = parsed.role;
          const organizationId = (session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;
          try {
            await writeViewAs({ sessionId: session.id, userId: user.id, role: to, organizationId });
          } catch (err) {
            notReady(err);
          }

          const cookie = ctx.context.createAuthCookie("view_as", { maxAge: COOKIE_MAX_AGE });
          if (to) ctx.setCookie(cookie.name, to, cookie.attributes);
          else ctx.setCookie(cookie.name, "", { ...cookie.attributes, maxAge: 0 });

          const headers = ctx.headers ?? new Headers();
          void recordAuthEvent({
            action: "auth.view_as.changed",
            outcome: "success",
            userId: user.id,
            userEmail: user.email ?? null,
            organizationId,
            actorUserId: user.id,
            actorEmail: user.email ?? null,
            endpoint: "/view-as",
            ipAddress: extractIp(headers),
            userAgent: headers.get("user-agent"),
            metadata: { from: from ?? "self", to: to ?? "self", sessionId: session.id },
          }).catch(() => {});

          return ctx.json({ viewAsRole: to });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;

/** Navnet på hint-cookien uden præfiks (til dokumentation/tests). */
export { VIEW_AS_COOKIE };
