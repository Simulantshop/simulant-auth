// Opretter view_as ("Vis som rolle") i auth-DB'en. Idempotent, kun additivt (samme indhold som view_as-delen af drizzle/0005_view_as.sql).
require("dotenv/config");
const { createClient } = require("@libsql/client");

(async () => {
  const c = createClient({ url: process.env.SIMULANT_AUTH_DB_URL, authToken: process.env.SIMULANT_AUTH_DB_TOKEN });
  await c.execute(`CREATE TABLE IF NOT EXISTS view_as (
    session_id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    organization_id TEXT,
    created_at INTEGER DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
    FOREIGN KEY (session_id) REFERENCES session(id) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (user_id) REFERENCES user(id) ON UPDATE no action ON DELETE cascade
  )`);
  await c.execute("CREATE INDEX IF NOT EXISTS view_as_user_idx ON view_as(user_id)");
  const n = await c.execute("SELECT count(*) AS n FROM view_as");
  console.log("view_as ok", n.rows[0]);
})().catch((e) => { console.error(e); process.exit(1); });
