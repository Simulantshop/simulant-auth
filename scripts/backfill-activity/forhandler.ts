import type { BackfillEvent, Ctx, Extractor } from "./types";

/**
 * Forhandler (butikken hvor eleverne handler hos leverandøren). Live logges
 * via trackActivity med den indloggede elev og elevens skole (pickSchool).
 * Kilder her:
 * - orders → order.placed. Køberen er audit_logs(order.create).actorAuthId,
 *   ellers customers.stack_auth_id (Better-Auth id), ellers kundens mail.
 *   Gæsteordrer uden kunde springes over. Ordrer fra godkendte rekvisitioner
 *   (b2b_requisitions.order_id) er ikke order.placed live og springes over.
 * - companies + company_members(role owner, uden invited_by) → company.created.
 * - company_invitations.invited_by → company.colleague_invited.
 * B2B-tabellerne (rekvisitioner, tilbud, returer, indkøbslister) er tomme.
 * Skolen: orders.school_organization_id eller den gemte notificationSchool
 * i order.create-auditten (sådan live finder den). Ellers kun hvis entydig:
 * brugerens medlemskaber (uden admin-team og arkiverede skoler) filtreret på
 * butikkens assigned_team_ids skal give præcis én skole (som pickSchool og
 * resolveOrderSchool, der heller ikke gætter).
 */

type Usable = { admin: Set<string>; archived: Set<string> };

async function loadOrgFilter(ctx: Ctx): Promise<Usable> {
  const admin = new Set<string>();
  const archived = new Set<string>();
  for (const o of await ctx.qDb("auth", "select id, slug, metadata from organization")) {
    if (o.slug === "simulant-admin") admin.add(String(o.id));
    try {
      if (JSON.parse(String(o.metadata || "{}")).archived) archived.add(String(o.id));
    } catch {
      archived.add(String(o.id));
    }
  }
  return { admin, archived };
}

function parseIds(v: unknown): string[] {
  try {
    const a = JSON.parse(String(v ?? "[]"));
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const forhandler: Extractor = {
  app: "forhandler",
  db: "forhandler",
  async run(ctx) {
    const filter = await loadOrgFilter(ctx);
    const tenants = new Map<string, string[]>();
    for (const t of await ctx.q("select id, assigned_team_ids from tenants")) tenants.set(String(t.id), parseIds(t.assigned_team_ids));
    const customers = new Map<string, string>();
    for (const c of await ctx.q("select id, stack_auth_id, email from customers")) {
      const u = ctx.userById(c.stack_auth_id) ?? ctx.userByEmail(c.email);
      if (u) customers.set(String(c.id), u.id);
    }

    /** Entydig skole for brugeren i butikken, ellers "". */
    const schoolFor = (userId: string, tenantId: string): string => {
      const assigned = tenants.get(tenantId) ?? [];
      const usable = ctx
        .orgsOfUser(userId)
        .filter((o) => !filter.admin.has(o) && !filter.archived.has(o) && (assigned.length === 0 || assigned.includes(o)));
      return usable.length === 1 ? usable[0] : "";
    };

    const out: BackfillEvent[] = [];

    const orders = await ctx.q(
      `select o.id, o.tenant_id, o.customer_id, o.order_number, o.created_at, o.school_organization_id,
              json_extract(a.metadata,'$.actorAuthId') as actor_id,
              json_extract(a.metadata,'$.notificationSchool.organizationId') as audit_org
         from orders o
         left join audit_logs a on a.resource_id = o.id and a.tenant_id = o.tenant_id and a.action = 'order.create'
        where o.id not in (select order_id from b2b_requisitions where order_id is not null)`,
    );
    for (const r of orders) {
      const userId = (r.actor_id ? ctx.userById(r.actor_id)?.id : undefined) ?? customers.get(String(r.customer_id)) ?? "";
      if (!userId && r.customer_id == null) continue; // gæst
      const org = String(r.school_organization_id ?? r.audit_org ?? "") || (userId ? schoolFor(userId, String(r.tenant_id)) : "");
      out.push({
        action: "order.placed",
        userId,
        organizationId: org,
        target: { type: "order", id: String(r.id), label: String(r.order_number) },
        createdAt: ctx.ms(r.created_at) ?? NaN,
        source: `orders:${r.id}`,
      });
    }

    const companies = await ctx.q(
      `select c.id, c.tenant_id, c.created_at, m.customer_id
         from companies c join company_members m on m.company_id = c.id and m.role = 'owner' and m.invited_by is null`,
    );
    for (const r of companies) {
      const userId = customers.get(String(r.customer_id)) ?? "";
      out.push({
        action: "company.created",
        userId,
        organizationId: userId ? schoolFor(userId, String(r.tenant_id)) : "",
        target: { type: "company", id: String(r.id) },
        createdAt: ctx.ms(r.created_at) ?? NaN,
        source: `companies:${r.id}`,
      });
    }

    const invites = await ctx.q(
      `select i.id, i.company_id, i.invited_by, i.created_at, c.tenant_id
         from company_invitations i join companies c on c.id = i.company_id`,
    );
    for (const r of invites) {
      const userId = customers.get(String(r.invited_by)) ?? "";
      out.push({
        action: "company.colleague_invited",
        userId,
        organizationId: userId ? schoolFor(userId, String(r.tenant_id)) : "",
        target: { type: "company", id: String(r.company_id) },
        createdAt: ctx.ms(r.created_at) ?? NaN,
        source: `company_invitations:${r.id}`,
      });
    }
    return out;
  },
};
