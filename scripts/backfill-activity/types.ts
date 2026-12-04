/**
 * Fælles typer til backfill af elevaktivitet (scripts/backfill-activity.ts).
 * Hver app har én extractor (<app>.ts), der læser appens egen DB (kun
 * læsning) og returnerer historiske handlinger med originalt tidspunkt.
 */
export type Row = Record<string, unknown>;

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

export interface Ctx {
  /** Read-only SQL mod appens egen DB (positional args: ?). */
  q(sql: string, args?: unknown[]): Promise<Row[]>;
  /** Read-only SQL mod en anden apps DB (nøgle som i DB_<NAVN>_URL, fx "simdesk"). */
  qDb(db: string, sql: string, args?: unknown[]): Promise<Row[]>;
  userById(id: unknown): AuthUser | undefined;
  /** Mail matches uden hensyn til store/små bogstaver. */
  userByEmail(email: unknown): AuthUser | undefined;
  orgExists(id: unknown): boolean;
  /** Medlemsrolle i auth (student, workspace_admin …) eller undefined. */
  memberRole(userId: string, orgId: string): string | undefined;
  /** Organisationer brugeren er medlem af. */
  orgsOfUser(userId: string): string[];
  /** Normaliserer tidsstempler (sekunder, ms, ISO-tekst, "YYYY-MM-DD HH:MM:SS" = UTC) til ms. */
  ms(v: unknown): number | null;
}

export interface BackfillEvent {
  /** Skal matche ACTION_PATTERN og helst et navn fra activity-catalog/<app>.ts. */
  action: string;
  userId: string;
  userEmail?: string | null;
  userName?: string | null;
  organizationId: string;
  target?: { type: string; id?: string | number | null; label?: string | null } | null;
  /** Originalt tidspunkt (ms). */
  createdAt: number;
  /** Unik kilde, "<tabel>:<id>" (runneren sætter "<app>:" foran). */
  source: string;
  metadata?: Record<string, unknown>;
}

export interface Extractor {
  /** App-slug som i activity_event.app (fx "insurance", ikke "efforsikring"). */
  app: string;
  /** Hvilken DB-nøgle (DB_<NAVN>_URL) appen ligger i. */
  db: string;
  run(ctx: Ctx): Promise<BackfillEvent[]>;
}
