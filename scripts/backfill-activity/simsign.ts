import type { BackfillEvent, Ctx, Extractor } from "./types";

/**
 * SimSign: contract_events (kontraktens egen historik) + contract_templates.
 * Mapping som live-kaldene (trackActivity efter hver rute i simulant-simsign):
 * - created → contract.created; source=uploaded_pdf → contract.uploaded;
 *   copiedFrom → contract.duplicated; source=api (integrations-API) springes over.
 * - edited med field=recipient → contract.recipient_chosen, ellers contract.edited.
 * - sent → contract.sent; email_sent med resend=true → contract.reminded;
 *   cancelled → contract.cancelled. Aktør = actor (Better-Auth id).
 * - signed (actor sender/recipient) → contract.signed {side}: afsender =
 *   owner_user_id, modtager = recipient_email slået op i auth.
 * - declined → contract.declined (modtager via recipient_email).
 * - contract_templates → template.created (owner_user_id).
 * System/cron (simulated_signed, completed, automatiske mails, opened) og
 * demo-/rundturskontrakter (is_demo, tour_demo) tages ikke.
 * Org = kontraktens/skabelonens organization_id; mangler den (ældre rækker,
 * slettede kontrakter), brugerens eneste medlemskab – som live faldt tilbage
 * til den aktive organisation.
 */
function orgFor(ctx: Ctx, userId: string, org: unknown): string {
  if (org) return String(org);
  const mine = ctx.orgsOfUser(userId);
  return mine.length === 1 ? mine[0] : "";
}

export const simsign: Extractor = {
  app: "simsign",
  db: "simsign",
  async run(ctx) {
    const [events, templates] = await Promise.all([
      ctx.q(`select e.id, e.contract_id, e.type, e.actor, e.created_at,
                    json_extract(e.payload, '$.source') as src,
                    json_extract(e.payload, '$.copiedFrom') as copied_from,
                    json_extract(e.payload, '$.field') as field,
                    json_extract(e.payload, '$.resend') as resend,
                    c.id as cid, c.owner_user_id, c.recipient_email, c.organization_id, c.title,
                    c.is_demo, c.tour_demo
               from contract_events e
               left join contracts c on c.id = e.contract_id
              where e.type in ('created','edited','sent','email_sent','cancelled','signed','declined')`),
      ctx.q("select id, owner_user_id, organization_id, name, created_at from contract_templates"),
    ]);
    const out: BackfillEvent[] = [];

    for (const e of events) {
      if (Number(e.is_demo ?? 0) || Number(e.tour_demo ?? 0)) continue;
      const type = String(e.type);
      let action: string | null = null;
      let userRef: unknown = e.actor;
      let byEmail: unknown = null;
      let metadata: Record<string, unknown> | undefined;
      if (type === "created") {
        if (e.src === "api") continue;
        action = e.src === "uploaded_pdf" ? "contract.uploaded" : e.copied_from != null ? "contract.duplicated" : "contract.created";
      } else if (type === "edited") action = e.field === "recipient" ? "contract.recipient_chosen" : "contract.edited";
      else if (type === "sent") action = "contract.sent";
      else if (type === "email_sent") action = Number(e.resend) === 1 ? "contract.reminded" : null;
      else if (type === "cancelled") action = "contract.cancelled";
      else if (type === "signed" || type === "declined") {
        if (e.cid == null) continue;
        const side = type === "declined" ? "recipient" : e.actor === "sender" ? "sender" : "recipient";
        action = type === "signed" ? "contract.signed" : "contract.declined";
        if (side === "sender") userRef = e.owner_user_id;
        else { userRef = null; byEmail = e.recipient_email; }
        if (type === "signed") metadata = { side };
      }
      if (!action) continue;
      const user = ctx.userById(userRef) ?? ctx.userByEmail(byEmail);
      const at = ctx.ms(e.created_at);
      if (!user || at == null) continue;
      out.push({
        action,
        userId: user.id,
        organizationId: orgFor(ctx, user.id, e.organization_id),
        createdAt: at,
        source: `contract_events:${e.id}`,
        target: { type: "contract", id: String(e.contract_id), label: (e.title as string) ?? null },
        metadata,
      });
    }

    for (const t of templates) {
      const user = ctx.userById(t.owner_user_id);
      const at = ctx.ms(t.created_at);
      if (!user || at == null) continue;
      out.push({
        action: "template.created",
        userId: user.id,
        organizationId: orgFor(ctx, user.id, t.organization_id),
        createdAt: at,
        source: `contract_templates:${t.id}`,
        target: { type: "template", id: String(t.id), label: (t.name as string) ?? null },
      });
    }
    return out;
  },
};
