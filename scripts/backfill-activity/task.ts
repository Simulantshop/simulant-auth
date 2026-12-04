import type { BackfillEvent, Extractor, Row } from "./types";

/**
 * Task: live logges via trackActivity/logTaskActivity (simulant-task
 * src/lib/activity.ts). Kilder her:
 * - task_activity (opgavens egen historik, aktør = mail) → samme navne som
 *   taskActivityAction. "apikey:…"-aktører (API) springes over.
 * - task_comment → task.commented (historikken fik først "commented" senere).
 * - audit_log med mail-aktør (medlemmer, API-nøgler …) → navnet som live.
 * - order_assignment: én række pr. ordreinterval, men live logger én
 *   handling pr. tildeling → grupperes på (opretter, virksomhed, modtager,
 *   tidspunkt) til order.assigned / order.missing_items_registered.
 * - ticket_assignment: grupperes på samme måde til ticket.assigned.
 * - order.completed: ordrer med status "Færdig ordre" tilskrives modtageren
 *   (kun modtager eller admin må skifte status) på updated_at, men kun når
 *   rækken har sit eget updated_at (masseopdateringer/migreringer springes
 *   over). ticket.completed tages ikke med: status synkes fra SimDesk.
 * Skolen er workspace.organization_id (personlige workspaces har ingen).
 * project.created tages ikke med: project har ingen opretter-kolonne.
 */

/** Samme navnelogik som toActivityAction i simulant-task/src/lib/activity-map.ts. */
function toActivityAction(name: string, prefix = "task"): string | null {
  const parts = name
    .toLowerCase()
    .split(".")
    .map((p) => p.replace(/[^a-z0-9_]+/g, "_").replace(/^[^a-z]+/, "").replace(/_+$/, ""))
    .filter(Boolean);
  if (parts.length === 0) return null;
  const action = (parts.length === 1 ? [prefix, ...parts] : parts).join(".");
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(action) ? action : null;
}

/** Som taskActivityAction i activity-map.ts. */
function taskActivityAction(action: string, payload: unknown): string | null {
  let status: unknown;
  try {
    status = (typeof payload === "string" ? JSON.parse(payload) : payload)?.status;
  } catch {
    status = undefined;
  }
  switch (action) {
    case "moved_column":
      return "task.moved";
    case "checklist_done":
      return "task.checklist_item_done";
    case "status_changed":
      return status === "done" ? "task.completed" : "task.status_changed";
    default:
      return toActivityAction(action.replace(/\./g, "_"), "task");
  }
}

export const task: Extractor = {
  app: "task",
  db: "task",
  async run(ctx) {
    const out: BackfillEvent[] = [];
    const push = (r: Row, action: string | null, email: unknown, source: string, target: BackfillEvent["target"], metadata?: Record<string, unknown>) => {
      if (!action) return;
      out.push({
        action,
        userId: ctx.userByEmail(email)?.id ?? "",
        organizationId: String(r.organization_id ?? ""),
        target,
        createdAt: ctx.ms(r.created_at) ?? NaN,
        source,
        metadata,
      });
    };

    const acts = await ctx.q(
      `select a.id, a.task_id, a.actor_email, a.action, a.payload, a.created_at, w.organization_id
         from task_activity a join task t on t.id = a.task_id join workspace w on w.id = t.workspace_id
        where a.actor_email like '%@%'`,
    );
    for (const r of acts) push(r, taskActivityAction(String(r.action), r.payload), r.actor_email, `task_activity:${r.id}`, { type: "task", id: String(r.task_id) });

    const comments = await ctx.q(
      `select c.id, c.task_id, c.author_email, c.created_at, w.organization_id
         from task_comment c join task t on t.id = c.task_id join workspace w on w.id = t.workspace_id`,
    );
    for (const r of comments) push(r, "task.commented", r.author_email, `task_comment:${r.id}`, { type: "task", id: String(r.task_id) });

    const audits = await ctx.q(
      `select a.id, a.actor_email, a.action, a.target, a.target_id, a.created_at, w.organization_id
         from audit_log a left join workspace w on w.id = a.workspace_id
        where a.actor_email like '%@%'`,
    );
    for (const r of audits) {
      push(r, toActivityAction(String(r.action)), r.actor_email, `audit_log:${r.id}`, r.target ? { type: String(r.target), id: (r.target_id as string) ?? null } : null);
    }

    // Én tildeling = alle rækker fra samme kald (samme opretter, modtager og tidspunkt).
    const orders = await ctx.q(
      `select min(o.id) as id, o.created_by_email, o.assignee_email, o.created_at, w.organization_id,
              min(o.order_number_start) as first, max(o.order_number_end) as last, count(*) as rows_n,
              max(o.missing_items <> 'none') as missing
         from order_assignment o join workspace w on w.id = o.workspace_id
        where o.created_by_email like '%@%'
        group by o.workspace_id, o.created_by_email, o.assignee_email, o.created_at, (o.missing_items <> 'none')`,
    );
    for (const r of orders) {
      const label = r.first === r.last ? `Ordre ${r.first}` : `Ordre ${r.first}–${r.last}`;
      push(r, Number(r.missing) ? "order.missing_items_registered" : "order.assigned", r.created_by_email, `order_assignment:${r.id}`, { type: "order", id: Number(r.first), label });
    }

    const done = await ctx.q(
      `select o.id, o.assignee_email, o.updated_at as created_at, o.order_number_start as n, w.organization_id
         from order_assignment o
         join order_status s on s.id = o.status
         join workspace w on w.id = o.workspace_id
        where s.legacy_key = 'completed' and o.updated_at > o.created_at
          and (select count(*) from order_assignment x where x.updated_at = o.updated_at) = 1`,
    );
    for (const r of done) push(r, "order.completed", r.assignee_email, `order_assignment:${r.id}:completed`, { type: "order_assignment", id: String(r.id), label: `Ordre ${r.n}` }, { inferredActor: "assignee" });

    const tickets = await ctx.q(
      `select min(t.id) as id, min(t.ticket_id) as ticket_id, t.created_by_email, t.created_at, w.organization_id, count(*) as n
         from ticket_assignment t join workspace w on w.id = t.workspace_id
        where t.created_by_email like '%@%'
        group by t.workspace_id, t.created_by_email, t.assignee_email, t.created_at`,
    );
    for (const r of tickets) push(r, "ticket.assigned", r.created_by_email, `ticket_assignment:${r.id}`, { type: "ticket", id: String(r.ticket_id) }, { created: Number(r.n) });

    return out;
  },
};
