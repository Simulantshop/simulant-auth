import type { BackfillEvent, Extractor } from "./types";

/**
 * SimPOS. Butikken = skolens organisation (organization_id), som live
 * (viewer.active.id). Kilder, mappet til de navne run() logger live
 * (simulant-pos src/lib/activity-map.ts):
 * - audit_log: shift.open → shift.opened, shift.close → shift.closed,
 *   store.setup → store.setup, inspection.plant → inspection.issue_planted.
 *   store.demo_setup (aktør "demo-provisioning") springes over.
 * - sales: kind sale → sale.completed, kind refund → sale.refunded
 *   (cashier_user_id; kun kassen, ikke kiosk; også træningssalg, de går
 *   live gennem samme action).
 * - pos_journal: 13008 (X-rapport, kun skrevet af logXReportAction) →
 *   shift.x_report; 13028 (annullering af linje/bon, logVoidAction) →
 *   sale.line_voided.
 * Øvrige tabeller (kunder, tilbud, kampagner, indkøb, afhentning, stempling,
 * kassebevægelser) er tomme; varer og lagerbevægelser kommer fra webshop-synk.
 */
const AUDIT: Record<string, string> = {
  "shift.open": "shift.opened",
  "shift.close": "shift.closed",
  "store.setup": "store.setup",
  "inspection.plant": "inspection.issue_planted",
};
const JOURNAL: Record<number, string> = { 13008: "shift.x_report", 13028: "sale.line_voided" };

export const pos: Extractor = {
  app: "pos",
  db: "pos",
  async run(ctx) {
    const [audit, sales, journal] = await Promise.all([
      ctx.q("select id, organization_id, actor_user_id, action, created_at from audit_log"),
      ctx.q("select id, organization_id, kind, training, receipt_no, cashier_user_id, created_at from sales where coalesce(channel, 'till') = 'till'"),
      ctx.q("select id, organization_id, event_code, user_id, json_extract(payload, '$.kind') as kind, created_at from pos_journal where event_code in (13008, 13028)"),
    ]);
    const out: BackfillEvent[] = [];
    const push = (action: string | undefined, uid: unknown, org: unknown, t: unknown, source: string, target: BackfillEvent["target"], metadata?: Record<string, unknown>) => {
      const user = ctx.userById(uid);
      const at = ctx.ms(t);
      if (!action || !user || at == null) return;
      out.push({ action, userId: user.id, organizationId: String(org ?? ""), createdAt: at, source, target, metadata });
    };

    for (const r of audit) push(AUDIT[String(r.action)], r.actor_user_id, r.organization_id, r.created_at, `audit_log:${r.id}`, { type: String(r.action).split(".")[0] });
    for (const s of sales) {
      const action = s.kind === "sale" ? "sale.completed" : s.kind === "refund" ? "sale.refunded" : undefined;
      push(action, s.cashier_user_id, s.organization_id, s.created_at, `sales:${s.id}`, { type: "sale", id: String(s.id), label: s.receipt_no != null ? String(s.receipt_no) : null }, { training: Number(s.training) === 1 });
    }
    for (const j of journal) {
      const action = JOURNAL[Number(j.event_code)];
      push(action, j.user_id, j.organization_id, j.created_at, `pos_journal:${j.id}`, { type: action.split(".")[0] }, j.kind ? { kind: j.kind } : undefined);
    }
    return out;
  },
};
