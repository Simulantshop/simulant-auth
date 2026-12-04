import type { BackfillEvent, Extractor } from "./types";

/**
 * Salary: kun tabeller med en aktør (Better-Auth id) kan bruges.
 * organizationId = company_id (Salarys virksomheds-id er skolens org-id, som live).
 *
 * - payroll_audit_events (lønaudit, spejles live via mirrorAuditToActivity):
 *   navne som AUDIT_ACTIONS i src/lib/activity-map.ts. Kun gennemførte
 *   handlinger; payroll_approval_started (mellemtrin) og
 *   payroll_approval_blocked (afvist forsøg) springes over.
 * - payroll_bookkeeping_export_events "generated" → bookkeeping.exported
 *   (live logges præcis når eksportfilen genereres).
 * Medarbejdere, timer, fravær, engangstillæg, lønperioder og skattekort har
 * ingen aktør-kolonne og kan ikke tilskrives en bruger → ikke med.
 * payrolls/time_registrations.approved_by_user_id er dækket af lønaudit
 * (ingen godkendelser uden audit-række; "Demo Admin"-godkendelser har intet id).
 */
const AUDIT_ACTIONS: Record<string, string> = {
  time_approved: "time.approved",
  time_approval_revoked: "time.approval_revoked",
  payroll_first_approval: "payroll.first_approval",
  payroll_approval_policy_changed: "payroll.approval_policy_changed",
  payroll_approved: "payroll.approved",
  payroll_cancelled: "payroll.cancelled",
  payroll_restored: "payroll.restored",
  payroll_reopened: "payroll.reopened",
};

export const salary: Extractor = {
  app: "salary",
  db: "salary",
  async run(ctx) {
    const out: BackfillEvent[] = [];
    const audit = await ctx.q(
      "select id, company_id, payroll_id, time_registration_id, action, actor_user_id, actor_role, created_at from payroll_audit_events order by created_at",
    );
    for (const r of audit) {
      const action = AUDIT_ACTIONS[String(r.action)];
      const createdAt = ctx.ms(r.created_at);
      if (!action || !createdAt) continue;
      // Vedligeholdelse ("maintenance:…", rolle system) er ikke en brugerhandling.
      const userId = String(r.actor_user_id ?? "");
      if (r.actor_role === "system" || userId.includes(":")) continue;
      out.push({
        action,
        userId,
        organizationId: String(r.company_id),
        target: r.payroll_id
          ? { type: "payroll", id: String(r.payroll_id) }
          : r.time_registration_id
            ? { type: "time_registration", id: String(r.time_registration_id) }
            : null,
        createdAt,
        source: `payroll_audit_events:${r.id}`,
      });
    }

    const exports = await ctx.q(
      `select e.id, e.company_id, e.payroll_id, e.actor_user_id, e.reference, e.created_at
         from payroll_bookkeeping_export_events e where e.action = 'generated' order by e.created_at`,
    );
    for (const r of exports) {
      const createdAt = ctx.ms(r.created_at);
      if (!createdAt) continue;
      out.push({
        action: "bookkeeping.exported",
        userId: String(r.actor_user_id),
        organizationId: String(r.company_id),
        target: { type: "payroll", id: String(r.payroll_id), label: (r.reference as string) ?? null },
        createdAt,
        source: `payroll_bookkeeping_export_events:${r.id}`,
      });
    }
    return out;
  },
};
