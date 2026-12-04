import type { BackfillEvent, Extractor } from "./types";

/**
 * Klaviyo: kilde er audit_log. Live spejles en audit-række, når aktørens
 * mail er den indloggede brugers (mirrorAuditToActivity), så backfill tager
 * alle rækker med en rigtig mail som aktør. Systemaktører (cron:…,
 * forhandler-integration, simulishop-webhook, team_sync uden aktør) springes
 * over. Skolen er workspace.organization_id, ligesom live (organizationFor).
 */

/** Samme navnelogik som toActivityAction i simulant-klaviyo/src/lib/activity-map.ts. */
function toActivityAction(name: string): string | null {
  const parts = name
    .toLowerCase()
    .split(".")
    .map((p) => p.replace(/[^a-z0-9_]+/g, "_").replace(/^[^a-z]+/, "").replace(/_+$/, ""))
    .filter(Boolean);
  if (parts.length === 0) return null;
  const action = (parts.length === 1 ? ["klaviyo", ...parts] : parts).join(".");
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(action) ? action : null;
}

/** Som activityTarget i activity-map.ts. */
function activityTarget(action: string, target: unknown, targetId: unknown) {
  if (targetId == null || targetId === "") return null;
  const t = typeof target === "string" ? target : "";
  const type = (t && /^[a-z_]+$/.test(t) ? t : action.split(".")[0]) || "item";
  return { type, id: String(targetId) };
}

export const klaviyo: Extractor = {
  app: "klaviyo",
  db: "klaviyo",
  async run(ctx) {
    const rows = await ctx.q(
      `select a.id, a.action, a.actor_email, a.target, a.target_id, a.created_at, w.organization_id
         from audit_log a left join workspace w on w.id = a.workspace_id
        where a.actor_email like '%@%'`,
    );
    const out: BackfillEvent[] = [];
    for (const r of rows) {
      const action = toActivityAction(String(r.action));
      if (!action) continue;
      out.push({
        action,
        userId: ctx.userByEmail(r.actor_email)?.id ?? "",
        organizationId: String(r.organization_id ?? ""),
        target: activityTarget(action, r.target, r.target_id),
        createdAt: ctx.ms(r.created_at) ?? NaN,
        source: `audit_log:${r.id}`,
      });
    }
    return out;
  },
};
