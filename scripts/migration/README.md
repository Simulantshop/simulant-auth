# Migration scripts

The Stack Auth → Better-Auth migration is **complete**. The export-from-Stack
script has been removed; what remains is the import-to-Better-Auth tooling,
which is still useful for re-importing from any source that produces a
compatible `stack-export.json` (the format is plain JSON — schema in
`import-to-better-auth.ts`).

## Files

- `import-to-better-auth.ts` — reads `stack-export.json`, inserts users +
  organizations + memberships into the auth DB. Idempotent on `id`. Stops
  before the first write if a membership points at a user or organization
  that cannot be imported. Users
  arrive with `password = NULL` so they go through the forgot-password
  flow on first sign-in.
- `dedupe-export.cjs` — collapses duplicate-email users in
  `stack-export.json` (keep earliest signup with name, drop the rest).
  Run before `import-to-better-auth.ts` if Better-Auth's unique-email
  constraint barks at the data.
  Stops without touching the file if a dropped user has a membership (or
  role) the kept user lacks.
- `truncate-and-import.cjs` is blocked. It wiped every user, organization
  and login before importing; the migration is done, so it only prints a
  message and exits 1.

## Required env

Put in `simulant-auth/.env.local`:

```bash
SIMULANT_AUTH_DB_URL=libsql://simulant-auth-db.database.bullma.de
SIMULANT_AUTH_DB_TOKEN=<token>
```

## Running

```bash
node scripts/migration/dedupe-export.cjs
bunx tsx scripts/migration/import-to-better-auth.ts
```

`stack-export.json` is gitignored — it contains user PII (emails, names).
Delete it once import is complete and verified.

## Verification

```bash
node scripts/verify-mirror.cjs
```

Compares `stack-export.json` to the live DB and reports missing/extra
users, organizations, and memberships.

## Post-migration

The Stack Auth project can be retired once:
1. Every user has reset their password (sent via login.simulant.shop's
   forgot-password flow).
2. All Coolify apps are pointing at login.simulant.shop / Better-Auth
   (env vars updated, deployments fresh).
3. PrestaShop SSO module is rewired (see `simulant-prestaauth/MIGRATION-TO-BETTER-AUTH.md`)
   or accepted as out-of-scope.
