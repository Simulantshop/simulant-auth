import { eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import { onboardingProgress } from "./onboarding-schema";
import { isValidSystemSlug, type OnboardingProgress } from "./onboarding";
import { viewAsRoleForUser } from "./view-as-server";
import { onboardingRowsForView, viewAsSystemKey } from "./view-as-logic";

export interface OnboardingSessionOptions {
  /**
   * Sessionens id (session.session.id). Så gælder "Vis som rolle" kun, hvis den er valgt i netop denne
   * session. Giv den i alle kald eller i ingen, så læsning og skrivning bruger samme nøgle.
   */
  sessionId?: string | null;
}

/**
 * "Vis som rolle": ser en superadmin Simulant som en anden rolle, læses og skrives rundturens
 * fremdrift under en egen nøgle pr. rolle (`va:<rolle>:<system>`) på den rigtige bruger. Demoen viser
 * da rundturen som en ny bruger i rollen ville se den, og superadminens egne guides røres ikke.
 */
async function storageKey(userId: string, system: string, opts?: OnboardingSessionOptions): Promise<string> {
  const viewAs = await viewAsRoleForUser(userId, opts?.sessionId);
  return viewAs ? viewAsSystemKey(system, viewAs) : system;
}

/**
 * Serverhjælpere til den fælles onboarding-fremdrift (tabellen onboarding_progress i auth-databasen).
 * Kaldes kun med en bruger-id fra en verificeret session; tager aldrig bruger-id fra klienten.
 * Kan importeres direkte (`@simulant/auth/onboarding-server`) af apps med egen Better-Auth-instans,
 * så den fælles `auth` (og dens BETTER_AUTH_URL m.m.) ikke initialiseres.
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
export async function getOnboarding(userId: string, opts?: OnboardingSessionOptions): Promise<OnboardingProgress[] | null> {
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
    return onboardingRowsForView(rows, await viewAsRoleForUser(userId, opts?.sessionId));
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
export async function markSystemStarted(userId: string, system: string, version = 1, opts?: OnboardingSessionOptions): Promise<void> {
  assertArgs(userId, system, version);
  await insertStarted(userId, await storageKey(userId, system, opts), version);
}

async function insertStarted(userId: string, system: string, version: number): Promise<void> {
  await db
    .insert(onboardingProgress)
    .values({ userId, system, startedAt: new Date(), completedAt: null, version })
    .onConflictDoNothing({ target: [onboardingProgress.userId, onboardingProgress.system] });
}

/**
 * Markerer rundturen i et system som gennemført. Kaldes kun, når brugeren har gennemført
 * sidste trin (aldrig ved start eller afbrydelse). Versionen sænkes aldrig, og en ældre version end
 * den gemte ændrer intet.
 */
export async function markSystemCompleted(userId: string, system: string, version = 1, opts?: OnboardingSessionOptions): Promise<void> {
  assertArgs(userId, system, version);
  system = await storageKey(userId, system, opts);
  const now = new Date();
  await db
    .insert(onboardingProgress)
    .values({ userId, system, startedAt: now, completedAt: now, version })
    .onConflictDoUpdate({
      target: [onboardingProgress.userId, onboardingProgress.system],
      set: {
        // En ældre version (gammel fane) må ikke gøre en nyere, kun startet version gennemført.
        completedAt: sql`case when ${version} >= ${onboardingProgress.version} then ${now.getTime()} else ${onboardingProgress.completedAt} end`,
        version: sql`max(${onboardingProgress.version}, ${version})`,
      },
    });
}

/**
 * Noterer at brugeren har lukket rundturen uden at gennemføre den ("Luk – fortsæt senere").
 * Tæller aldrig som gennemført: rækken oprettes som startet, hvis den mangler, og et allerede
 * gennemført system røres ikke. `closed_at`/`close_count` skrives kun, hvis kolonnerne findes
 * (scripts/add-onboarding-closed-columns.cjs); ellers gemmes kun "startet", og der kastes ikke.
 * Returnerer om lukningen blev gemt.
 */
export async function markSystemClosed(userId: string, system: string, version = 1, opts?: OnboardingSessionOptions): Promise<boolean> {
  assertArgs(userId, system, version);
  system = await storageKey(userId, system, opts);
  await insertStarted(userId, system, version);
  try {
    await db.run(sql`UPDATE onboarding_progress
      SET closed_at = ${Date.now()}, close_count = coalesce(close_count, 0) + 1
      WHERE user_id = ${userId} AND system = ${system} AND completed_at IS NULL`);
    return true;
  } catch (err) {
    console.warn(
      "[@simulant/auth] markSystemClosed: closed_at/close_count mangler (kør scripts/add-onboarding-closed-columns.cjs):",
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

const MAX_USERS_PER_QUERY = 200;

function toDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  return Number.isFinite(n) ? new Date(n) : null;
}

/**
 * Fremdrift for flere brugere på én gang (fx lærerens oversigt over skolens elever i Console).
 * Kalderen SKAL selv have tjekket, at den aktuelle bruger må se disse brugere (samme skole og
 * rolle lærer/elevansvarlig/superadmin); hjælperen filtrerer ikke på skole.
 * Alle id'er findes i resultatet (tom liste = intet startet). `closedAt`/`closeCount` er med,
 * når kolonnerne findes. Returnerer `null` ved databasefejl.
 */
export async function getOnboardingForUsers(
  userIds: readonly string[],
): Promise<Map<string, OnboardingProgress[]> | null> {
  const ids = [...new Set(userIds.filter((id) => typeof id === "string" && id.length > 0))];
  const result = new Map<string, OnboardingProgress[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return result;
  try {
    for (let i = 0; i < ids.length; i += MAX_USERS_PER_QUERY) {
      const chunk = ids.slice(i, i + MAX_USERS_PER_QUERY);
      const rows = await db
        .select({
          userId: onboardingProgress.userId,
          system: onboardingProgress.system,
          startedAt: onboardingProgress.startedAt,
          completedAt: onboardingProgress.completedAt,
          version: onboardingProgress.version,
        })
        .from(onboardingProgress)
        .where(inArray(onboardingProgress.userId, chunk));
      const closed = new Map<string, { closedAt: Date | null; closeCount: number }>();
      try {
        const res = await db.all<{ user_id: string; system: string; closed_at: unknown; close_count: unknown }>(
          sql`SELECT user_id, system, closed_at, close_count FROM onboarding_progress
              WHERE user_id IN (${sql.join(chunk.map((id) => sql`${id}`), sql`, `)})`,
        );
        for (const r of res) {
          closed.set(`${r.user_id}\u0000${r.system}`, {
            closedAt: toDate(r.closed_at),
            closeCount: Number(r.close_count ?? 0) || 0,
          });
        }
      } catch {
        // Kolonnerne findes ikke endnu: oversigten virker stadig, bare uden "lukket".
      }
      // Rækker fra "Vis som rolle" er demo og vises ikke i oversigten.
      for (const { userId, ...row } of onboardingRowsForView(rows, null)) {
        const extra = closed.get(`${userId}\u0000${row.system}`);
        result.get(userId)?.push(extra ? { ...row, ...extra } : row);
      }
    }
    return result;
  } catch (err) {
    console.error(
      "[@simulant/auth] getOnboardingForUsers failed:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}
