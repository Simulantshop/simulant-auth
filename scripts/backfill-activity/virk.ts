import type { BackfillEvent, Extractor } from "./types";

/**
 * Virk: audit_events (auditedMutation). Hver række er en lykkedes handling
 * af den indloggede bruger (actor_user_id = Better-Auth id) med virksomhedens
 * organization_id – præcis det live-spejlingen (mirrorAudit) bruger.
 * Mapping = virkActivityAction fra simulant-virk src/lib/activity-map.ts:
 * read_changed tæller kun som marked_unread (read=false); flagged deles i
 * flagged/unflagged. Kun handlinger der faktisk er logget historisk kommer med.
 */
const ACTION_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

function virkActivityAction(action: string, metadata: Record<string, unknown> = {}): string | null {
  if (action === "message.read_changed") return metadata.read === false ? "message.marked_unread" : null;
  if (action === "message.flagged") return metadata.flagged === false ? "message.unflagged" : "message.flagged";
  return ACTION_PATTERN.test(action) ? action : null;
}

export const virk: Extractor = {
  app: "virk",
  db: "virk",
  async run(ctx) {
    const rows = await ctx.q("select id, action, actor_user_id, actor_email, organization_id, target, metadata, created_at from audit_events order by id");
    const out: BackfillEvent[] = [];
    for (const r of rows) {
      let meta: Record<string, unknown> = {};
      try {
        meta = JSON.parse(String(r.metadata ?? "{}"));
      } catch {}
      const action = virkActivityAction(String(r.action), meta);
      const user = ctx.userById(r.actor_user_id) ?? ctx.userByEmail(r.actor_email);
      const at = ctx.ms(r.created_at);
      if (!action || !user || at == null) continue;
      out.push({
        action,
        userId: user.id,
        organizationId: String(r.organization_id ?? ""),
        createdAt: at,
        source: `audit_events:${r.id}`,
        target: { type: action.split(".")[0], id: String(r.target ?? "").slice(0, 120) || null },
        metadata: { count: Number(meta.count ?? 1) },
      });
    }
    return out;
  },
};
