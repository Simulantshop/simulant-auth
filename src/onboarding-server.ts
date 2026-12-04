import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { onboardingProgress } from "./onboarding-schema";
import { isValidSystemSlug, type OnboardingProgress } from "./onboarding";

/**
 * Serverhjælpere til den fælles onboarding-fremdrift (tabellen onboarding_progress i auth-databasen).
 * Kaldes kun med en bruger-id fra en verificeret session; tager aldrig bruger-id fra klienten.
 */

function assertArgs(userId: string, system: string, version: number): void {
  if (!userId) throw new Error("onboarding: userId mangler");
  if (!isValidSystemSlug(system)) throw new Error(`onboarding: ugyldigt system "${system}"`);
  if (!Number.isInteger(version) || version < 1 || version > 1000) {
    throw new Error(`onboarding: ugyldig version ${version}`);
  }
}

/**
 * Brugerens fremdrift i alle systemer. Returnerer `null` ved databasefejl, så kalderen kan
 * vælge ikke at tvinge en rundtur igennem, når fremdriften ikke kan læses (ellers ville et
 * udfald låse brugeren i en rundtur, der ikke kan gemmes).
 */
export async function getOnboarding(userId: string): Promise<OnboardingProgress[] | null> {
  if (!userId) return [];
  try {
    const rows = await db
      .select({
        system: onboardingProgress.system,
        startedAt: onboardingProgress.startedAt,
        completedAt: onboardingProgress.completedAt,
        version: onboardingProgress.version,
      })
      .from(onboardingProgress)
      .where(eq(onboardingProgress.userId, userId));
    return rows;
  } catch (err) {
    console.error(
      "[@simulant/auth] getOnboarding failed:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

/**
 * Noterer at rundturen i et system er startet. Ændrer ikke en eksisterende række (et allerede
 * gennemført system bliver ikke "ugennemført" af en genafspilning). Tæller aldrig som set.
 */
export async function markSystemStarted(userId: string, system: string, version = 1): Promise<void> {
  assertArgs(userId, system, version);
  await db
    .insert(onboardingProgress)
    .values({ userId, system, startedAt: new Date(), completedAt: null, version })
    .onConflictDoNothing({ target: [onboardingProgress.userId, onboardingProgress.system] });
}

/**
 * Markerer rundturen i et system som gennemført. Kaldes kun, når brugeren har gennemført
 * sidste trin (aldrig ved start eller afbrydelse). Versionen sænkes aldrig.
 */
export async function markSystemCompleted(userId: string, system: string, version = 1): Promise<void> {
  assertArgs(userId, system, version);
  const now = new Date();
  await db
    .insert(onboardingProgress)
    .values({ userId, system, startedAt: now, completedAt: now, version })
    .onConflictDoUpdate({
      target: [onboardingProgress.userId, onboardingProgress.system],
      set: {
        completedAt: now,
        version: sql`max(${onboardingProgress.version}, ${version})`,
      },
    });
}
