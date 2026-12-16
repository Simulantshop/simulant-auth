import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { extractIp, recordAuthEvent } from "./audit";
import { readViewAs, viewAsSelfRole, writeViewAs } from "./view-as-server";
import {
  VIEW_AS_COOKIE,
  parseViewAsBody,
  staffViewAsValid,
  viewAsAllowed,
  viewAsOptionsFor,
  type ViewAsRole,
} from "./view-as-logic";
import type { Role } from "./permissions";

/**
 * Better-Auth-plugin til "Vis som rolle". Serves af login.simulant.shop under /api/auth:
 *
 *   GET  /api/auth/view-as   → { canViewAs: true, viewAsRole, selfRole, options }   (401 uden session, 403 for andre)
 *   POST /api/auth/view-as   body { role: "workspace_admin" | "student_manager" | "student" | null }
 *
 * Hvem kan vælge (tjekket i databasen ved hvert kald): en rigtig superadmin (member.role 'superadmin'
 * i en skole eller user.role 'admin') kan vælge alle roller; en vejleder (workspace_admin) eller
 * elevansvarlig (student_manager) i sessionens aktive skole kan kun vælge roller under sin egen, og
 * visningen gælder kun i den skole. Hvert skift logges i auth_event som `auth.view_as.changed`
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

function forbidden(message: string): never {
  throw APIError.fromStatus("FORBIDDEN", { message, code: "VIEW_AS_FORBIDDEN" });
}

/** Brugerens egen rolle ("superadmin" eller rollen i den aktive skole); 403 hvis hun intet kan vælge. */
async function requireSelfRole(
  user: { id: string; role?: string | null },
  session: { id: string },
): Promise<{ selfRole: Role; activeOrganizationId: string | null }> {
  let res: { selfRole: Role | null; activeOrganizationId: string | null } = { selfRole: null, activeOrganizationId: null };
  try {
    res = await viewAsSelfRole(
      { session: { id: session.id }, user: { id: user.id, role: user.role ?? null } },
      // Aktiv skole læses fra databasen (ikke fra cookie-cachen), så et skoleskift slår igennem med det samme.
      { fresh: true },
    );
  } catch (err) {
    notReady(err);
  }
  if (!res.selfRole || viewAsOptionsFor(res.selfRole).length === 0) {
    forbidden("Kun superadmins, vejledere og elevansvarlige kan se Simulant som en anden rolle.");
  }
  return { selfRole: res.selfRole, activeOrganizationId: res.activeOrganizationId };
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
          const { selfRole, activeOrganizationId } = await requireSelfRole(
            user as { id: string; role?: string | null },
            session as { id: string; activeOrganizationId?: string | null },
          );
          const row = await readViewAs(session.id);
          let viewAsRole = row && row.userId === user.id ? row.role : null;
          if (
            viewAsRole &&
            selfRole !== "superadmin" &&
            !staffViewAsValid({ viewAsRole, staffRole: selfRole, rowOrganizationId: row?.organizationId, activeOrganizationId })
          ) {
            viewAsRole = null;
          }
          return ctx.json({ canViewAs: true, viewAsRole, selfRole, options: viewAsOptionsFor(selfRole) });
        },
      ),
      setViewAs: createAuthEndpoint(
        "/view-as",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const { session, user } = ctx.context.session;
          const { selfRole, activeOrganizationId } = await requireSelfRole(
            user as { id: string; role?: string | null },
            session as { id: string; activeOrganizationId?: string | null },
          );
          const parsed = parseViewAsBody(ctx.body);
          if (!parsed.ok) throw APIError.fromStatus("BAD_REQUEST", { message: parsed.error, code: "VIEW_AS_INVALID" });
          // Kun nedad: en vejleder kan ikke vælge Vejleder eller højere, en elevansvarlig kun Elev.
          if (parsed.role && !viewAsAllowed(selfRole, parsed.role)) {
            forbidden("Du kan kun se Simulant som en rolle under din egen.");
          }

          const before = await readViewAs(session.id);
          const from: ViewAsRole | null = before && before.userId === user.id ? before.role : null;
          const to = parsed.role;
          const organizationId = activeOrganizationId;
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

          return ctx.json({ viewAsRole: to, selfRole });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;

/** Navnet på hint-cookien uden præfiks (til dokumentation/tests). */
export { VIEW_AS_COOKIE };
