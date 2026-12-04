import type { BackfillEvent, Extractor } from "./types";

/**
 * SKAT: ingen audit-tabel, men skattekontoens bevægelser (transactions)
 * har user_id (Better-Auth id) for handlinger fra server actions.
 * organizationId = workspace_id (som live, trackActivity bruger workspaceId).
 *
 * - "Report Submitted"/"Nulindberetning" med bruger → <type>.reported
 *   (typen fra tax_reports via transaction_id; API-indberetninger har ingen
 *   bruger og logges heller ikke live). Slettede rapporter (ingen type) springes over.
 * - "Indberetning tilbagekaldt" → report.cancelled.
 * - "Refund Paid" med bruger → refund.approved (lærer godkender negativ indberetning).
 * - tax_setting_changes: én række pr. skattetype pr. gem; samles pr.
 *   (workspace, bruger, tidspunkt) til ét frequency.changed. "api"/"backfill" springes over.
 * Udeladt: maintenance:/system:/Codex-rettelser, Salary-lønindberetninger
 * (sendt af Salary-appen, ikke en handling i SKAT), overpayment-refunderinger
 * (kun maintenance-brugere i data).
 */
const REPORTED = new Set(["moms", "askat", "ambidrag", "atp", "selskabsskat"]);
const LABEL: Record<string, string> = { moms: "Moms", askat: "A-skat", ambidrag: "AM-bidrag", atp: "ATP", selskabsskat: "Selskabsskat" };
const realUser = (u: unknown) => typeof u === "string" && /^[0-9a-f-]{36}$/i.test(u);

export const skat: Extractor = {
  app: "skat",
  db: "skat",
  async run(ctx) {
    const out: BackfillEvent[] = [];
    const rows = await ctx.q(
      `select t.id, t.action, t.user_id, t.workspace_id, t.datetime, r.id as report_id, r.type, r.value
         from transactions t
         left join tax_reports r on r.transaction_id = t.transaction_id and r.workspace_id = t.workspace_id
        where t.user_id is not null
          and t.action in ('Report Submitted','Nulindberetning','Indberetning tilbagekaldt','Refund Paid')
        order by t.id`,
    );
    for (const r of rows) {
      if (!realUser(r.user_id)) continue;
      const type = r.type == null ? null : String(r.type);
      let action: string | null = null;
      if (r.action === "Report Submitted" || r.action === "Nulindberetning") action = type && REPORTED.has(type) ? `${type}.reported` : null;
      else if (r.action === "Indberetning tilbagekaldt") action = "report.cancelled";
      else if (r.action === "Refund Paid") action = "refund.approved";
      const createdAt = ctx.ms(r.datetime);
      if (!action || !createdAt) continue;
      out.push({
        action,
        userId: String(r.user_id),
        organizationId: String(r.workspace_id),
        target: r.report_id == null ? null : { type: "tax_report", id: Number(r.report_id), label: type ? (LABEL[type] ?? type) : null },
        createdAt,
        source: `transactions:${r.id}`,
        metadata: type ? { taxType: type } : undefined,
      });
    }

    const freq = await ctx.q(
      `select min(id) as id, workspace_id, created_by, created_at, count(*) as n
         from tax_setting_changes
        group by workspace_id, created_by, created_at
        order by 1`,
    );
    for (const f of freq) {
      if (!realUser(f.created_by)) continue;
      const createdAt = ctx.ms(f.created_at);
      if (!createdAt) continue;
      out.push({
        action: "frequency.changed",
        userId: String(f.created_by),
        organizationId: String(f.workspace_id),
        createdAt,
        source: `tax_setting_changes:${f.id}`,
      });
    }
    return out;
  },
};
