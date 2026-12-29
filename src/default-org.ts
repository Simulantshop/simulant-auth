import { asc, eq } from "drizzle-orm";
import { db, schema } from "./db";
import { parseOrgMetadata } from "./org-metadata";

export interface DefaultOrgRow {
  id: string;
  name: string;
  slug: string | null;
  metadata: string | null;
}

/**
 * Skolen, der vælges automatisk, når sessionen ingen aktiv skole har: brugerens ældste medlemskab i
 * en skole, der ikke er arkiveret. Eneste sted reglen står; bruges både ved login (auth.ts) og af
 * resolveActiveOrg (server.ts), så de altid vælger den samme. null = ingen brugbar skole.
 */
export async function firstActiveMembershipOrg(userId: string): Promise<DefaultOrgRow | null> {
  const rows = (await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      metadata: schema.organization.metadata,
    })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
    .where(eq(schema.member.userId, userId))
    .orderBy(asc(schema.member.createdAt), asc(schema.member.id))) as DefaultOrgRow[];
  return rows.find((row) => !parseOrgMetadata(row.metadata).archived) ?? null;
}
