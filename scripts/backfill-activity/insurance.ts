import type { BackfillEvent, Extractor } from "./types";

/**
 * EF Forsikring (repo simulant-insurance, DB "efforsikring").
 *
 * Kilde: audit_log. Live spejles kun disse audit-navne, når aktøren selv er
 * den indloggede bruger (mirrorAuditToActivity): policy.create, policy.cancel,
 * damage.report, damage.answer, damage.complaint. Sagsbehandler-, AI-, cron-
 * og console-rækker (damage.take/approve/ai_*, cron.*, console.*) tages ikke.
 * Org = skolens stack_team_id via policen/skaden (som live: aktiv skole).
 *
 * Afledt som live:
 * - damage.images_attached: ved damage.report med vedhæftede billeder
 *   (damage_report_attachments uploadet af samme bruger).
 * - policy.bundle_discount_reached: ved policy.create, når skolen på det
 *   tidspunkt havde mindst 3 aktive policer inkl. den nye (oprettet før/samtidig
 *   og ikke opsagt før). Live tæller status='active' på oprettelsestidspunktet.
 * Ikke med: vehicle.looked_up, *.terms_downloaded (gemmes ingen steder).
 */
const MIRRORED = ["policy.create", "policy.cancel", "damage.report", "damage.answer", "damage.complaint"];
const BUNDLE_DISCOUNT_MIN_POLICIES = 3;

export const insurance: Extractor = {
  app: "efforsikring",
  // Den første import (4/12-2026) brugte "insurance"; nøglerne skal blive ved med at passe.
  sourcePrefix: "insurance",
  db: "efforsikring",
  async run(ctx) {
    const rows = await ctx.q(
      `select a.id, a.action, a.actor_user_id, a.actor_email, a.entity, a.entity_id, a.created_at,
              coalesce(p.school_id, d.school_id) as school_id, s.stack_team_id as org,
              p.policy_number, d.report_number
         from audit_log a
         left join policies p on a.entity = 'policy' and p.id = cast(a.entity_id as integer)
         left join damage_reports d on a.entity = 'damage_report' and d.id = cast(a.entity_id as integer)
         left join schools s on s.id = coalesce(p.school_id, d.school_id)
        where a.action in (${MIRRORED.map(() => "?").join(",")})
        order by a.id`,
      MIRRORED,
    );
    const policies = await ctx.q("select id, school_id, created_at, cancelled_at from policies");
    const attachments = await ctx.q("select report_id, uploaded_by_user_id as uid, count(*) as n from damage_report_attachments group by 1, 2");
    const attachCount = new Map(attachments.map((a) => [`${a.report_id}\u0000${a.uid}`, Number(a.n)]));

    const out: BackfillEvent[] = [];
    for (const r of rows) {
      const user = ctx.userById(r.actor_user_id) ?? ctx.userByEmail(r.actor_email);
      const at = ctx.ms(r.created_at);
      if (!user || at == null) continue;
      const organizationId = String(r.org ?? "");
      const action = String(r.action);
      const isPolicy = r.entity === "policy";
      const target = { type: String(r.entity), id: String(r.entity_id), label: (isPolicy ? r.policy_number : r.report_number) as string | null };
      out.push({ action, userId: user.id, organizationId, createdAt: at, source: `audit_log:${r.id}`, target });

      if (action === "damage.report") {
        const n = attachCount.get(`${r.entity_id}\u0000${user.id}`) ?? 0;
        if (n > 0) out.push({ action: "damage.images_attached", userId: user.id, organizationId, createdAt: at, source: `audit_log:${r.id}:images`, target, metadata: { count: n } });
      }
      if (action === "policy.create" && r.school_id != null) {
        // Aktive policer på skolen i det øjeblik policen blev tegnet (inkl. den nye).
        const active = policies.filter((p) => {
          if (p.school_id !== r.school_id) return false;
          const created = ctx.ms(p.created_at) ?? Infinity;
          const cancelled = ctx.ms(p.cancelled_at);
          return (created <= at || String(p.id) === String(r.entity_id)) && (cancelled == null || cancelled > at);
        }).length;
        if (active >= BUNDLE_DISCOUNT_MIN_POLICIES) {
          out.push({ action: "policy.bundle_discount_reached", userId: user.id, organizationId, createdAt: at, source: `audit_log:${r.id}:bundle`, target, metadata: { activePolicies: active } });
        }
      }
    }
    return out;
  },
};
