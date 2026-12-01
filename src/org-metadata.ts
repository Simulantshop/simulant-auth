// Ren parsing af organization.metadata. Ingen IO, ingen server-only, så den kan bruges i klientkode.

export interface OrgMetadata {
  cvr?: string;
  pNummer?: string;
  address?: string;
  slug?: string;
  archived?: boolean;
  entitlements?: string[];
  [key: string]: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/** Parse `organization.metadata` (stored as a JSON string) without throwing. */
export function parseOrgMetadata(raw: string | null | undefined): OrgMetadata {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? (parsed as OrgMetadata) : {};
  } catch {
    return {};
  }
}

/** Som parseOrgMetadata, men tager også et allerede parset objekt (fx fra better-auth's klient). */
export function toOrgMetadata(raw: unknown): OrgMetadata {
  if (typeof raw === "string") return parseOrgMetadata(raw);
  return isRecord(raw) ? (raw as OrgMetadata) : {};
}
