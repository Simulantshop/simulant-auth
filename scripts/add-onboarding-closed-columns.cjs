// Tilføjer closed_at og close_count til onboarding_progress ("Luk – fortsæt senere").
// Idempotent og kun additivt: tilføjer kun kolonner, der mangler. Koden virker også uden dem
// (markSystemClosed/getOnboardingForUsers springer lukket over), så rækkefølgen deploy/script er fri.
// Kør: node scripts/add-onboarding-closed-columns.cjs  (læser SIMULANT_AUTH_DB_URL/_TOKEN fra .env)
require("dotenv/config");
const { createClient } = require("@libsql/client");

const COLUMNS = [
  ["closed_at", "ALTER TABLE onboarding_progress ADD COLUMN closed_at INTEGER"],
  ["close_count", "ALTER TABLE onboarding_progress ADD COLUMN close_count INTEGER DEFAULT 0 NOT NULL"],
];

(async () => {
  const c = createClient({ url: process.env.SIMULANT_AUTH_DB_URL, authToken: process.env.SIMULANT_AUTH_DB_TOKEN });
  const info = await c.execute("PRAGMA table_info(onboarding_progress)");
  if (info.rows.length === 0) throw new Error("onboarding_progress findes ikke – kør scripts/create-onboarding-table.cjs først");
  const have = new Set(info.rows.map((r) => r.name));
  for (const [name, ddl] of COLUMNS) {
    if (have.has(name)) {
      console.log(`${name}: findes allerede`);
    } else {
      await c.execute(ddl);
      console.log(`${name}: tilføjet`);
    }
  }
  const after = await c.execute("PRAGMA table_info(onboarding_progress)");
  console.log("kolonner:", after.rows.map((r) => r.name).join(", "));
})().catch((e) => { console.error(e); process.exit(1); });
