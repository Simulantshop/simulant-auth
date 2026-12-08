import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { session, user } from "./schema";

/**
 * "Vis som rolle": én række pr. session, hvor en superadmin ser Simulant som en anden rolle.
 * Ingen række = egen rolle. Håndskrevet (ikke Better-Auth-genereret), samme mønster som auth_event.
 *
 * Bevidst en egen tabel og ikke et felt på `session`: Better Auth læser og skriver hele
 * session-rækken i alle apps, så et nyt session-felt ville knække login, indtil migrationen er kørt.
 * Rækken slettes sammen med sessionen (log ud, udløb).
 */
export const viewAs = sqliteTable(
  "view_as",
  {
    sessionId: text("session_id")
      .primaryKey()
      .references(() => session.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** workspace_admin | student_manager | student */
    role: text("role").notNull(),
    /** Aktiv skole da visningen blev valgt (kun til log). */
    organizationId: text("organization_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (t) => [index("view_as_user_idx").on(t.userId)],
);

export type ViewAsRow = typeof viewAs.$inferSelect;
