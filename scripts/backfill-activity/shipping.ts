import type { BackfillEvent, Extractor } from "./types";

/**
 * Shipping: kilde er audit_logs. Live spejles en audit-række kun, når den
 * indloggede bruger selv har handlet (mirrorAuditToActivity), så backfill
 * tager kun handlinger lavet i Shippings egen brugerflade:
 * - rækker med actor_user_id (logAudit fra server actions: import, manifest,
 *   refleksion, bulk-annullering, indstillinger …), aktør = Better-Auth id.
 * - shipment.created/cancelled/return_created (recordAudit i lib/shipments,
 *   kun mail): kun når forsendelsen ikke kommer fra en butik via API'et
 *   (PrestaShop/Forhandler/Simulishop-synk), dvs. external_shop_type er null,
 *   eller annulleringen har UI'ets egen begrundelse.
 * - PrestaShop: bm_simulant_labelsgenerator opretter/annullerer/returnerer
 *   kun når en medarbejder klikker på ordresiden i back office, og sender
 *   den indloggede medarbejders mail (created_by_email). Det er elevens egen
 *   handling (samme som Console's elevaktivitet), så de tæller med.
 *   Forhandler/Simulishop-synk opretter automatisk og tæller ikke.
 * Systemrækker (team_sync, billing, legacy_shop_linked) har ingen aktør og
 * kommer ikke med. organization_id er skolens Better-Auth org (aktivt team).
 */

/** Samme navnelogik som toActivityAction i simulant-shipping/src/lib/activity-map.ts. */
function toActivityAction(name: string): string | null {
  const parts = name
    .toLowerCase()
    .split(".")
    .map((p) => p.replace(/[^a-z0-9_]+/g, "_").replace(/^[^a-z]+/, "").replace(/_+$/, ""))
    .filter(Boolean);
  if (parts.length === 0) return null;
  const action = (parts.length === 1 ? ["shipping", ...parts] : parts).join(".");
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(action) ? action : null;
}

/** Som activityTarget i activity-map.ts. */
function activityTarget(action: string, target: unknown) {
  if (target == null || target === "") return null;
  const t = String(target);
  const m = /^([a-z_]+):(.+)$/.exec(t);
  if (m) return { type: m[1], id: m[2] };
  return { type: action.split(".")[0].replace(/s$/, ""), id: t, label: t };
}

const UI_CANCEL_REASONS = ["Annulleret af bruger", "Bulk-annullering"];
/** Klik i PrestaShop back office (bm_simulant_labelsgenerator). */
const PS = "prestashop";

export const shipping: Extractor = {
  app: "shipping",
  db: "shipping",
  async run(ctx) {
    // Sidevis (efter id): PrestaShop giver ~45k rækker, for meget til ét svar.
    const rows: Record<string, unknown>[] = [];
    for (let after = 0; ; ) {
      const page = await ctx.q(
        `select a.id, a.action, a.actor_user_id, a.actor_email, a.organization_id, a.target, a.created_at
           from audit_logs a
           left join shipments s on s.id = coalesce(json_extract(a.metadata,'$.shipmentId'), json_extract(a.metadata,'$.returnShipmentId'))
           left join shipments o on o.id = s.return_of_shipment_id
          where a.id > ? and (a.actor_user_id is not null
             or (a.action = 'shipment.created' and s.id is not null and (s.external_shop_type is null or s.external_shop_type = ?))
             or (a.action = 'shipment.return_created' and s.id is not null and (o.external_shop_type is null or o.external_shop_type = ?))
             or (a.action = 'shipment.cancelled' and s.id is not null
                 and (s.external_shop_type is null or s.external_shop_type = ? or json_extract(a.metadata,'$.reason') in (?, ?))))
          order by a.id limit 5000`,
        [after, PS, PS, PS, ...UI_CANCEL_REASONS],
      );
      rows.push(...page);
      if (page.length < 5000) break;
      after = Number(page[page.length - 1].id);
    }
    const out: BackfillEvent[] = [];
    for (const r of rows) {
      const action = toActivityAction(String(r.action));
      if (!action) continue;
      const user = r.actor_user_id ? ctx.userById(r.actor_user_id) : ctx.userByEmail(r.actor_email);
      out.push({
        action,
        userId: user?.id ?? "",
        organizationId: String(r.organization_id ?? ""),
        target: activityTarget(action, r.target),
        createdAt: ctx.ms(r.created_at) ?? NaN,
        source: `audit_logs:${r.id}`,
      });
    }
    return out;
  },
};
