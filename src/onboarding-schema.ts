import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./schema";

/**
 * Fælles onboarding-fremdrift for hele Simulant: én række pr. bruger og system.
 * Håndskrevet (ikke Better-Auth-genereret), samme mønster som auth_event.
 *
 * Et system tæller kun som set, når `completed_at` er sat (rundturen er gennemført),
 * aldrig fordi den er startet. `version` er rundturens version: hæves den i et system,
 * skal brugeren igennem igen (se `isSystemDone` i ./onboarding).
 */
export const onboardingProgress = sqliteTable(
  "onboarding_progress",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Systemets slug, fx "my", "console", "nordbank" (Consoles app-slugs). */
    system: text("system").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    version: integer("version").notNull().default(1),
  },
  (table) => [primaryKey({ columns: [table.userId, table.system] })],
);

export type OnboardingProgressRow = typeof onboardingProgress.$inferSelect;
export type NewOnboardingProgressRow = typeof onboardingProgress.$inferInsert;
