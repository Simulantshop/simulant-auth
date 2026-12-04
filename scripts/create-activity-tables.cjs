// Opretter activity_event + activity_presence i auth-DB'en. Idempotent, kun additivt.
require("dotenv/config");
const { createClient } = require("@libsql/client");

(async () => {
  const c = createClient({ url: process.env.SIMULANT_AUTH_DB_URL, authToken: process.env.SIMULANT_AUTH_DB_TOKEN });
  for (const stmt of [
    `CREATE TABLE IF NOT EXISTS activity_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app TEXT NOT NULL,
      action TEXT NOT NULL,
      outcome TEXT NOT NULL DEFAULT 'success',
      user_id TEXT NOT NULL,
      user_email TEXT,
      user_name TEXT,
      organization_id TEXT,
      role TEXT,
      target_type TEXT,
      target_id TEXT,
      target_label TEXT,
      metadata TEXT,
      created_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer))
    )`,
    "CREATE INDEX IF NOT EXISTS activity_event_org_created_idx ON activity_event(organization_id, created_at)",
    "CREATE INDEX IF NOT EXISTS activity_event_user_app_idx ON activity_event(user_id, app, created_at)",
    "CREATE INDEX IF NOT EXISTS activity_event_app_action_idx ON activity_event(app, action)",
    `CREATE TABLE IF NOT EXISTS activity_presence (
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL DEFAULT '',
      app TEXT NOT NULL,
      day TEXT NOT NULL,
      minutes INTEGER NOT NULL DEFAULT 1,
      first_seen_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, organization_id, app, day)
    )`,
    "CREATE INDEX IF NOT EXISTS activity_presence_org_day_idx ON activity_presence(organization_id, day)",
  ]) await c.execute(stmt);
  const n = await c.execute("SELECT (SELECT count(*) FROM activity_event) AS e, (SELECT count(*) FROM activity_presence) AS p");
  console.log("activity tables ok", n.rows[0]);
})().catch((e) => { console.error(e); process.exit(1); });
