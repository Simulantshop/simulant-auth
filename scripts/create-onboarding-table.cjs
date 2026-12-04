// Opretter onboarding_progress i auth-DB'en. Idempotent, kun additivt (samme indhold som drizzle/0004_onboarding_progress.sql).
require("dotenv/config");
const { createClient } = require("@libsql/client");

(async () => {
  const c = createClient({ url: process.env.SIMULANT_AUTH_DB_URL, authToken: process.env.SIMULANT_AUTH_DB_TOKEN });
  await c.execute(`CREATE TABLE IF NOT EXISTS onboarding_progress (
    user_id TEXT NOT NULL,
    system TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    completed_at INTEGER,
    version INTEGER DEFAULT 1 NOT NULL,
    PRIMARY KEY (user_id, system),
    FOREIGN KEY (user_id) REFERENCES user(id) ON UPDATE no action ON DELETE cascade
  )`);
  const n = await c.execute("SELECT count(*) AS n FROM onboarding_progress");
  console.log("onboarding_progress ok", n.rows[0]);
})().catch((e) => { console.error(e); process.exit(1); });
