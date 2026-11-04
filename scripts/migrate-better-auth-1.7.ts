import { readFileSync } from "node:fs";
import { createClient, type Client } from "@libsql/client";

/** Additive migration; preserve legacy columns and all existing credentials.
 * Production has extra historical OAuth columns, so generated ADD statements
 * must be checked individually rather than replayed blindly.
 */
export async function migrateBetterAuth17(client: Client) {
  const tx = await client.transaction("write");
  let applied = 0;
  let skipped = 0;
  let addedApplicationType = false;
  try {
    const sql = readFileSync(new URL("../drizzle/0003_better_auth_1_7_16.sql", import.meta.url), "utf8");
    for (let statement of sql.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) {
      const add = statement.match(/^ALTER TABLE `([a-z_]+)` ADD `([a-z_]+)`/);
      if (add) {
        const columns = (await tx.execute(`PRAGMA table_info("${add[1]}")`)).rows;
        if (columns.some(c => c.name === add[2])) { skipped++; continue; }
      }
      statement = statement.replace(/^CREATE TABLE /, "CREATE TABLE IF NOT EXISTS ")
        .replace(/^CREATE UNIQUE INDEX /, "CREATE UNIQUE INDEX IF NOT EXISTS ")
        .replace(/^CREATE INDEX /, "CREATE INDEX IF NOT EXISTS ");
      await tx.execute(statement);
      if (add?.[1] === "oauth_client" && add[2] === "application_type") addedApplicationType = true;
      applied++;
    }
    const unsupported = await tx.execute("SELECT COUNT(*) AS n FROM oauth_client WHERE type IS NOT NULL AND type NOT IN ('web','native')" + (addedApplicationType ? "" : " AND application_type IS NULL"));
    if (Number(unsupported.rows[0].n)) throw new Error("OAuth client type needs explicit review; no migration committed");
    await tx.execute("UPDATE oauth_client SET application_type = COALESCE(type, 'web')" + (addedApplicationType ? "" : " WHERE application_type IS NULL"));
    await tx.commit();
    return { applied, skipped };
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally { tx.close(); }
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  const url = process.env.SIMULANT_AUTH_DB_URL;
  if (!url) throw new Error("SIMULANT_AUTH_DB_URL is required");
  const client = createClient({ url, authToken: process.env.SIMULANT_AUTH_DB_TOKEN });
  try { console.log(JSON.stringify(await migrateBetterAuth17(client))); }
  finally { client.close(); }
}
