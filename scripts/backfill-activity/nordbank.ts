import type { BackfillEvent, Extractor } from "./types";

/**
 * Nordbank: kilde er audit_logs (user_id = Better-Auth id, company_id →
 * companies.organization_id), som live (src/lib/activity.ts mirrorActivity).
 * Navnene laves med Nordbanks egen mapAuditAction (kopi nedenfor).
 *
 * Kun brugerens egne, gennemførte handlinger (ALLOWED). Udeladt med vilje:
 * prestashop.capture.* (automatiske kortbetalinger, ~55k), team_sync.*,
 * auto-oprettede konti, backfill/repair/rollback/qa_cleanup, startkapital og
 * saldo-rettelser (drift), *.simid_initiated og *.initiated (mellemtrin; selve
 * handlingen logges ved godkendelse), *.failed og systemaktører.
 */

// --- kopi af src/lib/activity-map.ts (simulant-nordbank, origin/main) ---
const ACTIVITY_ACTION_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const SYSTEM_PREFIXES = ["team_sync."];
const SYSTEM_ACTIONS = new Set(["transfer.scheduled_auto", "transaction.downstream_probe", "forhandler.pay.shop_notified", "forhandler.pay.shop_notify_failed"]);
function isSystemActor(userId: string | null | undefined, role?: string | null): boolean {
  if (!userId) return true;
  return role === "system" || userId === "operator" || userId.startsWith("system");
}
function segment(s: string): string {
  const clean = s.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (!clean) return "";
  return /^[a-z]/.test(clean) ? clean : `x_${clean}`;
}
function mapAuditAction(auditAction: string): { action: string; outcome: "success" | "fail" } | null {
  if (!auditAction) return null;
  const lower = auditAction.toLowerCase();
  if (SYSTEM_ACTIONS.has(lower) || SYSTEM_PREFIXES.some((p) => lower.startsWith(p))) return null;
  let parts = lower.split(".").map(segment).filter(Boolean);
  let outcome: "success" | "fail" = "success";
  if (parts.length > 1 && (parts[parts.length - 1] === "failed" || parts[parts.length - 1] === "fail")) {
    outcome = "fail";
    parts = parts.slice(0, -1);
  }
  if (parts.length === 1) parts.push("done");
  const action = parts.join(".");
  return ACTIVITY_ACTION_PATTERN.test(action) ? { action, outcome } : null;
}
// --- slut kopi ---

/** Brugerhandlinger der tages med (nøglehandlinger + få naturlige sidehandlinger). */
const ALLOWED = new Set([
  // nøglehandlinger (activity-catalog/nordbank.ts)
  "account.create",
  "account.rename",
  "transfer.execute",
  "transfer.salary",
  "transfer.scheduled",
  "transfer.standing_order_created",
  "upcoming.create",
  "upcoming.approve",
  "upcoming.pay",
  "fikort.post",
  "card.create",
  "card.restrictions_update",
  "transaction.flag",
  "bank.loan",
  "refund_request.approved",
  // øvrige brugerhandlinger, samme navn som live
  "transaction.unflag",
  "transaction.bulk_flag",
  "transaction.bulk_unflag",
  "upcoming.reject",
  "upcoming.cancel",
  "refund_request.rejected",
  "fikort.scheduled",
  "card.blocked",
  "card.active",
  "card.delete",
  "account.archive",
  "account.unarchive",
  "apikey.create",
  "apikey.revoke",
  "prestashop.credit_note_repayment.manual",
]);

export const nordbank: Extractor = {
  app: "nordbank",
  db: "nordbank",
  async run(ctx) {
    const companies = await ctx.q("select id, organization_id from companies");
    const orgOf = new Map(companies.map((c) => [Number(c.id), c.organization_id == null ? null : String(c.organization_id)]));
    const rows = await ctx.q(
      `select id, user_id, user_email, role, action, target, company_id, created_at
         from audit_logs
        where action not like 'prestashop.capture.%' and action not like 'team_sync.%'
        order by id`,
    );
    const out: BackfillEvent[] = [];
    for (const r of rows) {
      const userId = r.user_id == null ? null : String(r.user_id);
      if (isSystemActor(userId, r.role as string | null)) continue;
      const mapped = mapAuditAction(String(r.action));
      if (!mapped || mapped.outcome !== "success" || !ALLOWED.has(mapped.action)) continue;
      const createdAt = ctx.ms(r.created_at);
      const org = r.company_id == null ? null : orgOf.get(Number(r.company_id));
      if (!createdAt) continue;
      const target = r.target == null ? null : String(r.target);
      out.push({
        action: mapped.action,
        userId: userId!,
        userEmail: (r.user_email as string) ?? null,
        // Ukendt org sendes tom, så runneren tæller den som no_org.
        organizationId: org ?? "",
        target: target ? { type: mapped.action.split(".")[0], id: target, label: target } : null,
        createdAt,
        source: `audit_logs:${r.id}`,
      });
    }
    return out;
  },
};
