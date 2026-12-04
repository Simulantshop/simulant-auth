import type { BackfillEvent, Extractor } from "./types";

/**
 * NemRefusion: to kilder.
 * - reportings (anmeldelser): created_by_user_id = Better-Auth id,
 *   organization_id = den aktive virksomheds org (som live).
 *   Indsendt (status ≠ draft, submitted_at) → sickness.reported (sygdom) /
 *   parental_leave.reported (barsel) på submitted_at.
 *   Gemt som kladde (last_draft_saved_at) → ét reporting.draft_saved på
 *   created_at (første gem; senere gem kendes ikke). Kladder importeret fra
 *   Salary (payload.salaryIntegration) er ikke brugerens eget gem → udeladt.
 *   Demo-rækker (is_demo) er genererede → udeladt.
 * - audit_events: brugerens sagshandlinger, omdøbt til live-navnene
 *   (activity-map.ts NEMREFUSION_ACTIONS). Automatisk sagsbehandler/udbetaling
 *   (case.decided, case.payout_confirmed) og case.submitted (dækket af
 *   reportings) udelades.
 * Mangler org på en anmeldelse, bruges brugerens eneste medlemskab (ellers no_org).
 */
const AUDIT_TO_ACTIVITY: Record<string, string> = {
  "case.attachment_uploaded": "case.attachment_uploaded",
  "case.attachment_deleted": "case.attachment_deleted",
  "case.follow_up": "case.follow_up_sent",
  "message.replied": "case.replied",
  "case.appealed": "case.appealed",
  "case.document_requested": "case.document_requested",
  "case.manually_approved": "case.reviewed",
  "organization_settings.updated": "organization.settings_saved",
  "organization_settings.reset": "organization.settings_reset",
};
const SUBMITTED: Record<string, string> = { sygdom: "sickness.reported", barsel: "parental_leave.reported" };

export const nemrefusion: Extractor = {
  app: "nemrefusion",
  db: "nemrefusion",
  async run(ctx) {
    const out: BackfillEvent[] = [];
    const orgFor = (userId: string, org: unknown) => {
      if (org != null && org !== "") return String(org);
      const orgs = ctx.orgsOfUser(userId);
      return orgs.length === 1 ? orgs[0] : "";
    };

    const reps = await ctx.q(
      `select id, uuid, kind, status, created_by_user_id, organization_id, created_at, submitted_at, last_draft_saved_at,
              json_extract(payload, '$.salaryIntegration') is not null as from_salary
         from reportings where is_demo = 0 order by id`,
    );
    for (const r of reps) {
      const userId = String(r.created_by_user_id);
      const org = orgFor(userId, r.organization_id);
      const kind = String(r.kind);
      const target = { type: "reporting", id: String(r.uuid), label: kind };
      const submittedAt = ctx.ms(r.submitted_at);
      if (r.status !== "draft" && submittedAt && SUBMITTED[kind]) {
        out.push({ action: SUBMITTED[kind], userId, organizationId: org, target, createdAt: submittedAt, source: `reportings:${r.id}:submitted`, metadata: { kind } });
      }
      const createdAt = ctx.ms(r.created_at);
      if (r.last_draft_saved_at != null && !Number(r.from_salary) && createdAt) {
        out.push({ action: "reporting.draft_saved", userId, organizationId: org, target, createdAt, source: `reportings:${r.id}:draft`, metadata: { kind } });
      }
    }

    const audit = await ctx.q("select id, organization_id, actor_user_id, action, entity_type, entity_id, created_at from audit_events order by id");
    for (const a of audit) {
      const action = AUDIT_TO_ACTIVITY[String(a.action)];
      const createdAt = ctx.ms(a.created_at);
      if (!action || !createdAt) continue;
      const userId = String(a.actor_user_id);
      out.push({
        action,
        userId,
        organizationId: orgFor(userId, a.organization_id),
        target: { type: a.entity_type === "reporting" ? "reporting" : "organization", id: String(a.entity_id) },
        createdAt,
        source: `audit_events:${a.id}`,
      });
    }
    return out;
  },
};
