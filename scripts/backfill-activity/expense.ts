import type { BackfillEvent, Extractor } from "./types";

/**
 * Expense: kilde er audit_logs (user_id = Better-Auth id, company_id →
 * companies.organization_id), præcis som live (src/lib/activity.ts
 * mirrorActivity). Navnene laves med Expenses egen mapAuditAction (kopi nedenfor).
 * Alle rækker er brugerhandlinger fra UI'et; kun systemaktører og
 * oprydnings-/reparationshandlinger (SKIP) udelades. Audit-tabellen skelner
 * ikke fejl (der logges kun ved succes). Se nederst for biblioteksinstallationer.
 */

// --- kopi af src/lib/activity-map.ts (simulant-expense, origin/main) ---
const ACTIVITY_ACTION_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const SYSTEM_PREFIXES = ["team_sync.", "shipping.billing."];
const SYSTEM_ACTIONS = new Set<string>(["forhandler_invoice.linked"]);
function isSystemActor(userId: string | null | undefined, role?: string | null): boolean {
  if (!userId) return true;
  return role === "system" || userId === "operator" || userId.startsWith("system");
}
function segment(s: string): string {
  const clean = s.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (!clean) return "";
  return /^[a-z]/.test(clean) ? clean : `x_${clean}`;
}
function mapAuditAction(auditAction: string): { action: string; outcome: "success" | "fail" } | null {
  if (!auditAction) return null;
  const lower = auditAction.toLowerCase();
  if (SYSTEM_ACTIONS.has(lower) || SYSTEM_PREFIXES.some((p) => lower.startsWith(p))) return null;
  let parts = lower.split(".").map(segment).filter(Boolean);
  let outcome: "success" | "fail" = "success";
  if (parts.length > 1 && (parts[parts.length - 1] === "failed" || parts[parts.length - 1] === "fail")) {
    outcome = "fail";
    parts = parts.slice(0, -1);
  }
  if (parts.length === 1) parts.push("done");
  const action = parts.join(".");
  return ACTIVITY_ACTION_PATTERN.test(action) ? { action, outcome } : null;
}
// --- slut kopi ---

/** Drift/oprydning, ikke elevhandlinger. */
const SKIP = /(^insurance\.|qa_cleanup|duplicate_cleanup)/;

export const expense: Extractor = {
  app: "expense",
  db: "expense",
  async run(ctx) {
    const companies = await ctx.q("select id, organization_id from companies");
    const orgOf = new Map(companies.map((c) => [Number(c.id), c.organization_id == null ? null : String(c.organization_id)]));
    const rows = await ctx.q("select id, company_id, user_id, user_email, action, target, target_id, created_at from audit_logs order by id");
    const out: BackfillEvent[] = [];
    for (const r of rows) {
      const userId = r.user_id == null ? null : String(r.user_id);
      if (isSystemActor(userId)) continue;
      const mapped = mapAuditAction(String(r.action));
      if (!mapped || mapped.outcome !== "success" || SKIP.test(mapped.action)) continue;
      const createdAt = ctx.ms(r.created_at);
      if (!createdAt) continue;
      const org = r.company_id == null ? null : orgOf.get(Number(r.company_id));
      const type = r.target == null ? mapped.action.split(".")[0] : String(r.target);
      out.push({
        action: mapped.action,
        userId: userId!,
        userEmail: (r.user_email as string) ?? null,
        // Ukendt org sendes tom, så runneren tæller den som no_org.
        organizationId: org ?? "",
        target: r.target_id != null || r.target != null ? { type, id: (r.target_id as string) ?? null } : null,
        createdAt,
        source: `audit_logs:${r.id}`,
      });
    }

    // Biblioteksinstallationer blev først auditeret 4/12-2026 (library.install_supplier).
    // Før det: leverandører med owner_user_id uden sender.create-audit, oprettet
    // efter audit-tabellens start (så manuelle oprettelser kan udelukkes).
    // "Installér alle" (mange leverandører på få sekunder) logges heller ikke
    // live → klynger med 5+ leverandører inden for 60 s springes over.
    // Lån-leverandøren ("Lån", oprettes af låneformularen) og demo-data udelades.
    const auditStart = rows.length ? ctx.ms(rows[0].created_at) : null;
    if (auditStart) {
      const libs = await ctx.q(
        `with c as (
           select s.id, s.owner_user_id, s.company_id, s.name, s.created_at from senders s
            where s.owner_user_id is not null and s.owner_user_id not like 'system%' and s.is_demo = 0
              and coalesce(s.category, '') <> 'Lån' and s.created_at >= ?
              and cast(s.id as text) not in (select target_id from audit_logs
                    where action in ('sender.create', 'library.install_supplier') and target_id is not null))
         select c.* from c
          where (select count(*) from c c2 where c2.owner_user_id = c.owner_user_id and c2.company_id = c.company_id
                   and abs(c2.created_at - c.created_at) < 60000) < 5
          order by c.id`,
        [auditStart],
      );
      for (const l of libs) {
        const createdAt = ctx.ms(l.created_at);
        if (!createdAt) continue;
        out.push({
          action: "library.install_supplier",
          userId: String(l.owner_user_id),
          organizationId: orgOf.get(Number(l.company_id)) ?? "",
          target: { type: "sender", id: String(l.id), label: (l.name as string) ?? null },
          createdAt,
          source: `senders:${l.id}`,
        });
      }
    }
    return out;
  },
};
