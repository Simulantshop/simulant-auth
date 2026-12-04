import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";

/**
 * Elevaktivitet på tværs af alle Simulant-apps. Én række pr. væsentlig
 * handling (opret, send, godkend, betal, slet …). Gemmes for altid
 * (ejerbeslutning 4/12-2026) – ingen automatisk sletning.
 *
 * Tabellerne oprettes af scripts/create-activity-tables.cjs (idempotent).
 */
export const activityEvent = sqliteTable(
  "activity_event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** App-slug, fx "nordbank", "simulishop", "skat". */
    app: text("app").notNull(),
    /** "<entitet>.<verbum>", fx "order.created", "transfer.sent". */
    action: text("action").notNull(),
    outcome: text("outcome", { enum: ["success", "fail"] }).notNull().default("success"),
    userId: text("user_id").notNull(),
    /** Mail på handlingstidspunktet (bevares hvis brugeren slettes). */
    userEmail: text("user_email"),
    userName: text("user_name"),
    organizationId: text("organization_id"),
    /** Rolle på handlingstidspunktet (student, workspace_admin …). */
    role: text("role"),
    targetType: text("target_type"),
    targetId: text("target_id"),
    targetLabel: text("target_label"),
    /** JSON. Aldrig hemmeligheder, kortnumre eller kodeord. */
    metadata: text("metadata"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (t) => [
    index("activity_event_org_created_idx").on(t.organizationId, t.createdAt),
    index("activity_event_user_app_idx").on(t.userId, t.app, t.createdAt),
    index("activity_event_app_action_idx").on(t.app, t.action),
  ],
);

/**
 * Tilstedeværelse: hvor meget tid en bruger bruger i en app pr. dag.
 * Apps sender et "jeg er her"-signal; hvert signal ≥ 60 s efter det
 * forrige tæller ét minut.
 */
export const activityPresence = sqliteTable(
  "activity_presence",
  {
    userId: text("user_id").notNull(),
    organizationId: text("organization_id").notNull().default(""),
    app: text("app").notNull(),
    /** Dansk dato, YYYY-MM-DD. */
    day: text("day").notNull(),
    minutes: integer("minutes").notNull().default(1),
    firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.organizationId, t.app, t.day] }),
    index("activity_presence_org_day_idx").on(t.organizationId, t.day),
  ],
);

export type ActivityEvent = typeof activityEvent.$inferSelect;
export type NewActivityEvent = typeof activityEvent.$inferInsert;
export type ActivityPresence = typeof activityPresence.$inferSelect;
