import type { AuthUser, BackfillEvent, Extractor } from "./types";

/**
 * SimDesk: live spejles sagshændelser (logTicketEvent) og enkelte
 * API-handlinger, kun når den indloggede bruger selv handlede. Kilder her:
 * - ticket_events (fra dec. 2025; skrives kun fra brugerens egne API-kald
 *   med session.id). CustomerResponse* er AI-kundens svar og springes over.
 *   Event-typerne oversættes som live (TICKET_EVENT_ACTIONS i activity-map).
 * - activity_logs ticket.assign → ticket.claimed (ticket_events har ingen
 *   "Claimed"-rækker; activity_logs findes kun fra sep. 2026).
 * - Udgående sager (tickets.direction='outbound', tickets.user = opretter):
 *   leverandør → supplier.contacted, prospect → ticket.outbound_created.
 * Genererede sager (generatorer, integrationer, user -1) tælles ikke: de
 * har ingen brugerhændelse. SimDesks egne bruger-id'er oversættes via
 * users.email (ellers username) til Better-Auth; skolen er
 * schools.organization_id for hændelsens school_id (= session.organizationId).
 */

const EVENT_ACTIONS: Record<string, string> = {
  Closed: "ticket.closed",
  ForceClosed: "ticket.force_closed",
  Reopened: "ticket.reopened",
  Claimed: "ticket.claimed",
  Unclaimed: "ticket.released",
  Assigned: "ticket.assigned",
  Unassigned: "ticket.unassigned",
  MessageSent: "ticket.replied",
  PriorityChanged: "ticket.priority_changed",
  FolderChanged: "ticket.moved",
  TagAdded: "ticket.tagged",
  TagRemoved: "ticket.untagged",
  Evaluated: "ticket.evaluated",
};

export const simdesk: Extractor = {
  app: "simdesk",
  db: "simdesk",
  async run(ctx) {
    const users = new Map<number, AuthUser | undefined>();
    for (const u of await ctx.q("select id, email, username from users")) {
      users.set(Number(u.id), ctx.userByEmail(u.email) ?? ctx.userByEmail(u.username));
    }
    const orgs = new Map<number, string>();
    for (const s of await ctx.q("select id, organization_id from schools")) orgs.set(Number(s.id), String(s.organization_id ?? ""));

    const out: BackfillEvent[] = [];
    const push = (action: string, userId: unknown, schoolId: unknown, at: unknown, source: string, ticketId: unknown) => {
      out.push({
        action,
        userId: users.get(Number(userId))?.id ?? "",
        organizationId: orgs.get(Number(schoolId)) ?? "",
        target: { type: "ticket", id: Number(ticketId), label: `Sag #${ticketId}` },
        createdAt: ctx.ms(at) ?? NaN,
        source,
      });
    };

    for (const r of await ctx.q("select id, ticket_id, user_id, school_id, event_type, created_at from ticket_events where user_id > 0")) {
      const action = EVENT_ACTIONS[String(r.event_type)];
      if (action) push(action, r.user_id, r.school_id, r.created_at, `ticket_events:${r.id}`, r.ticket_id);
    }

    for (const r of await ctx.q("select id, user_id, school_id, resource_id, created_at from activity_logs where action = 'ticket.assign' and user_id > 0")) {
      push("ticket.claimed", r.user_id, r.school_id, r.created_at, `activity_logs:${r.id}`, r.resource_id);
    }

    for (const r of await ctx.q(
      `select id, user, school, date_created, supplier_tenant_id, prospect_id from tickets
        where direction = 'outbound' and user > 0 and (supplier_tenant_id is not null or prospect_id is not null)`,
    )) {
      push(r.supplier_tenant_id != null ? "supplier.contacted" : "ticket.outbound_created", r.user, r.school, r.date_created, `tickets:${r.id}`, r.id);
    }
    return out;
  },
};
