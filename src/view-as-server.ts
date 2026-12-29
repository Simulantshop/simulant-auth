/**
 * "Vis som rolle" på serveren. Apps kalder `getViewAs`/`getEffectiveRole` ét sted: der hvor de i dag
 * bestemmer brugerens rolle i den aktive skole. Se docs/view-as.md.
 *
 * Importerer kun databasen (ikke den fælles `auth`), så apps med egen Better-Auth-instans kan bruge
 * modulet (`@simulant/auth/view-as-server`). Fejl (fx at tabellen endnu ikke findes) giver altid
 * brugerens egen rolle; visningen kan aldrig låse nogen ude eller give mere adgang.
 */
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "./db";
import { member, session as sessionTable, user as userTable } from "./schema";
import { viewAs } from "./view-as-schema";
import {
  VIEW_AS_STAFF_ROLES,
  effectiveRole,
  hasRole,
  hasViewAsHint,
  isViewAsRole,
  isViewAsSuperadmin,
  staffRoleOf,
  staffViewAsValid,
  viewAsOptionsFor,
  type ViewAsRole,
} from "./view-as-logic";
import type { Role } from "./permissions";

export * from "./view-as-logic";

/** Det apps skal give: sessionen fra getSession (kun id'er og user.role bruges). */
export interface ViewAsSessionLike {
  session: { id: string; activeOrganizationId?: string | null };
  user: { id: string; role?: string | null };
}

type HeadersLike = Pick<Headers, "get">;

// --- Hvem er superadmin (cache) ----------------------------------------------------------------
// Mængden er lille (en håndfuld brugere) og ændres sjældent. Én forespørgsel pr. minut pr. proces,
// så almindelige brugere aldrig koster et ekstra opslag.

const SUPERADMIN_TTL_MS = 60_000;
/** Øges ved resetViewAsCaches, så et opslag, der var i gang, ikke skriver en gammel cache. */
let cacheGeneration = 0;
let superadminCache: { ids: Set<string>; at: number } | null = null;
let superadminLoading: Promise<Set<string>> | null = null;

async function loadSuperadminIds(): Promise<Set<string>> {
  const now = Date.now();
  if (superadminCache && now - superadminCache.at < SUPERADMIN_TTL_MS) return superadminCache.ids;
  // Samtidige kald med kold cache deler ét opslag.
  superadminLoading ??= fetchSuperadminIds(now).finally(() => {
    superadminLoading = null;
  });
  return superadminLoading;
}

async function fetchSuperadminIds(now: number): Promise<Set<string>> {
  const gen = cacheGeneration;
  try {
    const rows = await db.all<{ id: string }>(sql`
      select user_id as id from member where (',' || replace(role, ' ', '') || ',') like '%,superadmin,%'
      union select id from user where role = 'admin'`);
    const ids = new Set(rows.map((r) => String(r.id)));
    if (gen === cacheGeneration) superadminCache = { ids, at: now };
    return ids;
  } catch (err) {
    console.error("[@simulant/auth] view-as: superadmin-opslag fejlede:", err instanceof Error ? err.message : String(err));
    return superadminCache?.ids ?? new Set();
  }
}

// --- Vejledere og elevansvarlige (cache) -------------------------------------------------------
// Medlemskaber med rollen workspace_admin/student_manager (personale). Lille mængde; én forespørgsel
// pr. minut pr. proces, så elever aldrig koster et ekstra opslag.

const STAFF_TTL_MS = 60_000;
let staffCache: { byUser: Map<string, Map<string, string>>; at: number } | null = null;
let staffLoading: Promise<Map<string, Map<string, string>>> | null = null;

async function loadStaffMemberships(): Promise<Map<string, Map<string, string>>> {
  const now = Date.now();
  if (staffCache && now - staffCache.at < STAFF_TTL_MS) return staffCache.byUser;
  staffLoading ??= fetchStaffMemberships(now).finally(() => {
    staffLoading = null;
  });
  return staffLoading;
}

async function fetchStaffMemberships(now: number): Promise<Map<string, Map<string, string>>> {
  const gen = cacheGeneration;
  try {
    // Også kommaseparerede roller ("member,workspace_admin").
    const like = sql.join(
      VIEW_AS_STAFF_ROLES.map((r) => sql`(',' || replace(role, ' ', '') || ',') like ${`%,${r},%`}`),
      sql` or `,
    );
    const rows = await db.all<{ user_id: string; organization_id: string; role: string }>(sql`
      select user_id, organization_id, role from member where ${like}`);
    const byUser = new Map<string, Map<string, string>>();
    for (const r of rows) {
      const staff = staffRoleOf(String(r.role));
      if (!staff) continue;
      const m = byUser.get(String(r.user_id)) ?? new Map<string, string>();
      m.set(String(r.organization_id), staff);
      byUser.set(String(r.user_id), m);
    }
    if (gen === cacheGeneration) staffCache = { byUser, at: now };
    return byUser;
  } catch (err) {
    console.error("[@simulant/auth] view-as: personale-opslag fejlede:", err instanceof Error ? err.message : String(err));
    return staffCache?.byUser ?? new Map();
  }
}

/** Kun til tests. */
export function resetViewAsCaches(): void {
  cacheGeneration++;
  superadminCache = null;
  staffCache = null;
  superadminLoading = null;
  staffLoading = null;
}

/**
 * Sessionens aktive skole: fra sessionen, hvis appen har den med (og `fresh` ikke er sat), ellers
 * fra databasen.
 */
async function activeOrgOf(session: ViewAsSessionLike, fresh = false): Promise<string | null> {
  const fromSession = session.session.activeOrganizationId;
  if (!fresh && fromSession !== undefined) return fromSession ?? null;
  try {
    const [row] = await db
      .select({ org: sessionTable.activeOrganizationId })
      .from(sessionTable)
      .where(eq(sessionTable.id, session.session.id))
      .limit(1);
    return row?.org ?? null;
  } catch {
    return null;
  }
}

/**
 * Vejleder-/elevansvarlig-rollen i den aktive skole (null = ingen, så ingen vælger).
 * `fresh` læser databasen direkte (endpointet).
 */
export async function staffRoleInOrg(
  userId: string,
  organizationId: string | null | undefined,
  opts: { fresh?: boolean } = {},
): Promise<Role | null> {
  if (!userId || !organizationId) return null;
  let role: string | null | undefined;
  if (opts.fresh) {
    const [row] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, userId), eq(member.organizationId, organizationId)))
      .limit(1);
    role = row?.role;
  } else {
    role = (await loadStaffMemberships()).get(userId)?.get(organizationId);
  }
  return staffRoleOf(role);
}

/**
 * Brugerens egen rolle i forhold til "Vis som": "superadmin" for platformens superadmins, ellers
 * rollen i den aktive skole, hvis den er vejleder/elevansvarlig; ellers null (ingen vælger).
 */
export async function viewAsSelfRole(
  session: ViewAsSessionLike,
  opts: { fresh?: boolean; activeOrganizationId?: string | null } = {},
): Promise<{ selfRole: Role | null; activeOrganizationId: string | null }> {
  const userId = session.user.id;
  const orgOf = async () =>
    opts.activeOrganizationId !== undefined ? opts.activeOrganizationId : await activeOrgOf(session, opts.fresh);
  if (await isSuperadminForViewAs(userId, { userRole: session.user.role ?? null, fresh: opts.fresh })) {
    return { selfRole: "superadmin", activeOrganizationId: await orgOf() };
  }
  // Elever (ikke i personale-cachen) koster ingen opslag.
  if (!opts.fresh && !(await loadStaffMemberships()).has(userId)) return { selfRole: null, activeOrganizationId: null };
  const activeOrganizationId = await orgOf();
  return { selfRole: await staffRoleInOrg(userId, activeOrganizationId, opts), activeOrganizationId };
}

/**
 * Om brugeren er en rigtig superadmin (member.role 'superadmin' i en skole eller user.role 'admin').
 * `fresh` springer cachen over (bruges af endpointet, der ændrer noget).
 */
export async function isSuperadminForViewAs(userId: string, opts: { userRole?: string | null; fresh?: boolean } = {}): Promise<boolean> {
  if (!userId) return false;
  // user.role fra sessionen bruges ikke: den kan komme fra en gammel cookie-cache. Databasen
  // (cachen omfatter user.role = 'admin') er sandheden.
  if (!opts.fresh) return (await loadSuperadminIds()).has(userId);
  const memberRows = (await db.select({ role: member.role }).from(member).where(eq(member.userId, userId))).filter((r) =>
    hasRole(r.role, "superadmin"),
  );
  const [u] = await db.select({ role: userTable.role }).from(userTable).where(eq(userTable.id, userId)).limit(1);
  return isViewAsSuperadmin({ memberRoles: memberRows.map(() => "superadmin"), userRole: u?.role ?? null });
}

// --- Læs/skriv visningen -----------------------------------------------------------------------

/** Visningen på en session (null = egen rolle eller fejl). */
export async function readViewAs(
  sessionId: string,
): Promise<{ userId: string; role: ViewAsRole; organizationId: string | null } | null> {
  if (!sessionId) return null;
  try {
    const [row] = await db
      .select({ userId: viewAs.userId, role: viewAs.role, organizationId: viewAs.organizationId })
      .from(viewAs)
      .where(eq(viewAs.sessionId, sessionId))
      .limit(1);
    return row && isViewAsRole(row.role) ? { userId: row.userId, role: row.role, organizationId: row.organizationId ?? null } : null;
  } catch (err) {
    console.error("[@simulant/auth] view-as: læsning fejlede:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** Gemmer (eller rydder med role = null) visningen på en session. Kaster ved databasefejl. */
export async function writeViewAs(input: {
  sessionId: string;
  userId: string;
  role: ViewAsRole | null;
  organizationId?: string | null;
}): Promise<void> {
  if (input.role == null) {
    await db.delete(viewAs).where(eq(viewAs.sessionId, input.sessionId));
    return;
  }
  await db
    .insert(viewAs)
    .values({
      sessionId: input.sessionId,
      userId: input.userId,
      role: input.role,
      organizationId: input.organizationId ?? null,
      createdAt: new Date(),
    })
    .onConflictDoUpdate({
      target: viewAs.sessionId,
      set: { role: input.role, organizationId: input.organizationId ?? null, createdAt: new Date() },
    });
}

/**
 * Visningen for en bruger, når kun bruger-id'et kendes (aktivitet, guides). Elever koster ikke et
 * opslag (superadmin- og personale-cachen). Har brugeren flere sessioner, gælder den nyeste
 * gyldige visning, medmindre `sessionId` er givet: så gælder kun visningen på netop den session (en
 * demo på klassens computer må ikke mærke arbejdet på brugerens egen). Giv den, når den kendes.
 */
export async function viewAsRoleForUser(userId: string, sessionId?: string | null): Promise<ViewAsRole | null> {
  if (!userId) return null;
  const superadmin = (await loadSuperadminIds()).has(userId);
  const staff = superadmin ? null : (await loadStaffMemberships()).get(userId);
  if (!superadmin && !staff) return null;
  try {
    const rows = await db
      .select({ role: viewAs.role, organizationId: viewAs.organizationId, activeOrg: sessionTable.activeOrganizationId })
      .from(viewAs)
      .innerJoin(sessionTable, eq(sessionTable.id, viewAs.sessionId))
      .where(and(eq(viewAs.userId, userId), gt(sessionTable.expiresAt, new Date()), sessionId ? eq(viewAs.sessionId, sessionId) : undefined))
      .orderBy(desc(viewAs.createdAt))
      .limit(5);
    for (const row of rows) {
      if (!isViewAsRole(row.role)) continue;
      if (superadmin) return row.role;
      // Vejleder/elevansvarlig: kun en visning, der stadig gælder (samme skole, rolle under egen).
      const valid = staffViewAsValid({
        viewAsRole: row.role,
        staffRole: row.activeOrg ? staff?.get(row.activeOrg) : null,
        rowOrganizationId: row.organizationId,
        activeOrganizationId: row.activeOrg,
      });
      if (valid) return row.role;
    }
    return null;
  } catch (err) {
    console.error("[@simulant/auth] view-as: brugeropslag fejlede:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

// --- Til apps ----------------------------------------------------------------------------------

export interface ViewAsState<R extends string | null | undefined = string | null | undefined> {
  /** Rollen appen skal bruge i resten af forespørgslen. */
  role: R | ViewAsRole;
  /** Brugerens rigtige rolle (som appen gav den). */
  realRole: R;
  /** Den valgte visning, eller null (egen rolle). */
  viewAsRole: ViewAsRole | null;
  /** Om brugeren må skifte visning (vis <ViewAsSwitcher/>). */
  canViewAs: boolean;
  /**
   * Brugerens egen rolle for vælgeren: "superadmin", eller rollen i den aktive skole for
   * vejledere/elevansvarlige; null når vælgeren ikke vises. Giv den til komponenterne (`selfRole`).
   */
  selfRole: Role | null;
}

/**
 * Hele visnings-tilstanden for forespørgslen. `realRole` er rollen appen selv har fundet
 * (member.role i den aktive skole, evt. efter effectiveShopRole). Giv gerne `headers`: uden
 * hint-cookien slås visningen ikke op i databasen.
 *
 * Superadmins kan se som alle roller. Vejledere og elevansvarlige kan se som roller under deres egen
 * i den aktive skole; deres visning gælder kun i den skole, hvor den blev valgt, og kun så længe
 * rollen stadig er under deres egen dér (tjekket mod databasen). Rollen bliver aldrig højere end
 * `realRole`.
 */
export async function getViewAs<R extends string | null | undefined>(opts: {
  session: ViewAsSessionLike | null | undefined;
  realRole: R;
  headers?: HeadersLike | null;
}): Promise<ViewAsState<R>> {
  const { session, realRole } = opts;
  const base: ViewAsState<R> = { role: realRole, realRole, viewAsRole: null, canViewAs: false, selfRole: null };
  const userId = session?.user?.id;
  const sessionId = session?.session?.id;
  if (!session || !userId || !sessionId) return base;
  let selfRole: Role | null = null;
  try {
    if (realRole === "superadmin") {
      selfRole = "superadmin";
    } else {
      ({ selfRole } = await viewAsSelfRole(session));
    }
  } catch {
    selfRole = null;
  }
  if (!selfRole || viewAsOptionsFor(selfRole).length === 0) return base;
  const withSwitcher: ViewAsState<R> = { ...base, canViewAs: true, selfRole };
  if (opts.headers && !hasViewAsHint(opts.headers.get("cookie"))) return withSwitcher;
  const row = await readViewAs(sessionId);
  if (!row || row.userId !== userId) return withSwitcher;
  if (selfRole !== "superadmin") {
    // Kun mens en vejleder/elevansvarlig faktisk ser som en anden rolle: tjek skole og rolle direkte
    // i databasen (ikke cache eller appens sessionskopi), så en nedgradering eller et skoleskift slår
    // igennem med det samme. Fejl = ingen visning.
    let valid = false;
    try {
      const fresh = await viewAsSelfRole(session, { fresh: true });
      valid =
        fresh.selfRole !== null &&
        fresh.selfRole !== "superadmin" &&
        staffViewAsValid({
          viewAsRole: row.role,
          staffRole: fresh.selfRole,
          rowOrganizationId: row.organizationId,
          activeOrganizationId: fresh.activeOrganizationId,
        });
      if (fresh.selfRole && fresh.selfRole !== "superadmin") selfRole = fresh.selfRole;
    } catch {
      valid = false;
    }
    if (!valid) return { ...withSwitcher, selfRole };
  }
  return {
    role: effectiveRole({ realRole, viewAsRole: row.role, isSuperadmin: true }),
    realRole,
    viewAsRole: row.role,
    canViewAs: true,
    selfRole,
  };
}

/** Kort form: rollen appen skal bruge. Brug den, hvor appen i dag bestemmer rollen. */
export async function getEffectiveRole<R extends string | null | undefined>(
  session: ViewAsSessionLike | null | undefined,
  realRole: R,
  headers?: HeadersLike | null,
): Promise<R | ViewAsRole> {
  return (await getViewAs({ session, realRole, headers })).role;
}

/** Den valgte visning, hvis brugeren ser som en anden rolle (og må det); ellers null. */
export async function isViewingAs(
  session: ViewAsSessionLike | null | undefined,
  headers?: HeadersLike | null,
): Promise<ViewAsRole | null> {
  // realRole null: superadmin-status skal komme fra databasen, ikke fra kalderen.
  return (await getViewAs({ session, realRole: null, headers })).viewAsRole;
}

// --- Hjælper til apps med et separat superadmin-flag -------------------------------------------

export interface AppViewAs<R extends string | null | undefined> {
  /** Rollen appen skal bruge (visningen, hvis brugeren ser som en anden rolle). */
  role: R | ViewAsRole | "superadmin";
  /** Appens superadmin-flag efter visningen: altid false, mens man ser som en anden rolle. */
  isSuperadmin: boolean;
  /** Den valgte visning, eller null. */
  viewAsRole: ViewAsRole | null;
  /** Om vælgeren skal vises (superadmins, vejledere og elevansvarlige; samme regel som endpointet). */
  canViewAs: boolean;
  /** Brugerens egen rolle til vælgeren (se ViewAsState.selfRole). */
  selfRole: Role | null;
}

/**
 * Til apps, der giver platformens superadmins adgang via et flag (fx `isPlatformSuperadmin`) i
 * stedet for en rolle i skolen. Mens en superadmin ser som en anden rolle, får appen præcis den
 * rolle (også i skoler, hvor superadminen ikke er medlem) og flaget slås fra, så siderne opfører
 * sig som for rollen.
 *
 * Vejledere og elevansvarlige: mens de ser som en lavere rolle i deres aktive skole, får appen
 * visningens rolle (aldrig højere end `memberRole`, når den er givet). `canViewAs`/`selfRole` kommer
 * altid fra databasen (samme regel som endpointet), uanset hvad appen giver som `memberRole`.
 */
export async function getAppViewAs<R extends string | null | undefined>(opts: {
  session: ViewAsSessionLike | null | undefined;
  /** Brugerens rolle i den aktive skole (member.role), eller null. */
  memberRole: R;
  /** Appens eget superadmin-flag. */
  isSuperadmin: boolean;
  headers?: HeadersLike | null;
}): Promise<AppViewAs<R>> {
  const realRole = (opts.isSuperadmin ? "superadmin" : opts.memberRole) as R | "superadmin";
  const base: AppViewAs<R> = { role: realRole, isSuperadmin: opts.isSuperadmin, viewAsRole: null, canViewAs: false, selfRole: null };
  const session = opts.session;
  if (!session?.user?.id || !session.session?.id) return base;
  let superadmin = false;
  try {
    superadmin = await isSuperadminForViewAs(session.user.id, { userRole: session.user.role ?? null });
  } catch {
    superadmin = false;
  }
  if (superadmin) {
    const va = await getViewAs({ session, realRole, headers: opts.headers });
    if (!va.viewAsRole) return { ...base, canViewAs: true, selfRole: "superadmin" };
    // Superadmin: med appens flag præcis visningens rolle (også i skoler uden medlemskab).
    return { role: va.role, isSuperadmin: false, viewAsRole: va.viewAsRole, canViewAs: true, selfRole: "superadmin" };
  }
  // Vejleder/elevansvarlig (aldrig med appens superadmin-flag, så flaget røres ikke her).
  const va = await getViewAs({ session, realRole: opts.memberRole, headers: opts.headers });
  if (!va.canViewAs) return base;
  if (!va.viewAsRole) return { ...base, canViewAs: true, selfRole: va.selfRole };
  return { role: va.role, isSuperadmin: false, viewAsRole: va.viewAsRole, canViewAs: true, selfRole: va.selfRole };
}
