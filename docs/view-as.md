# Vis som rolle (superadmins)

En superadmin kan på sin egen konto se Simulant som **Lærer**, **Elevansvarlig** eller **Elev**
(til demoer) og tilbage til **Superadmin**. Ingen demo-brugere, intet kontoskift, ingen
impersonation: brugeren er hele tiden sig selv, kun rollen appen bruger, skifter.

## Sådan virker det

- Visningen gemmes på sessionen i tabellen `view_as` (én række pr. session, slettes med
  sessionen). Den gælder derfor i alle apps med det samme via den fælles session-cookie.
  Bevidst ikke et felt på `session`: Better Auth læser hele session-rækken i alle apps, så et nyt
  felt ville knække login, indtil migrationen var kørt. Visningen ligger heller ikke i
  cookie-cachen, så et skift slår igennem ved næste forespørgsel.
- Endpoint på login-værten (Better-Auth-plugin `src/view-as-plugin.ts`):
  - `GET  https://login.simulant.shop/api/auth/view-as` → `{ canViewAs: true, viewAsRole }`
  - `POST https://login.simulant.shop/api/auth/view-as` med `{ "role": "workspace_admin" | "student_manager" | "student" | null }`
  - 401 uden session, 403 for alle andre end superadmins, 400 ved ugyldig rolle, 503 hvis
    tabellen ikke findes endnu.
- **Hvem er superadmin** (tjekkes i databasen ved hvert kald til endpointet):
  `member.role = 'superadmin'` i mindst én skole (det omfatter Consoles admin-team,
  `SIMULANT_ADMIN_TEAM_ID`) **eller** `user.role = 'admin'`. Det er de to måder, Simulant i dag
  giver superadmin-adgang på (se `isPlatformSuperadmin` og simsign/contracts' `isAdminRole`).
- **Aldrig højere rolle**: `effectiveRole` giver altid den laveste af den valgte visning og
  brugerens rigtige rolle i skolen. Ingen rolle i skolen forbliver ingen rolle. Er brugeren ikke
  (længere) superadmin, ignoreres en gemt visning.
- POST sætter en lille hint-cookie (`__Secure-better-auth.view_as`, domæne `.simulant.shop`). Apps
  slår kun visningen op, når hintet findes, så almindelige brugere ikke koster et ekstra opslag.

## Log

- Hvert skift logges i `auth_event`: `action = 'auth.view_as.changed'`, `user_id`, `user_email`,
  `organization_id` (aktiv skole), `created_at`, `metadata = { from, to, sessionId }`
  (`"self"` = egen rolle). Vises i Consoles audit-side sammen med de andre auth-hændelser.
- **Aktivitet** (`recordActivity`): registrerer stadig den rigtige bruger. Mens en superadmin ser
  som en anden rolle, får rækken `metadata.viewAsRole`, og `getAppStats`, `getActionCounts` og
  `activityByDay` (fremgang, rangliste, grafer) tæller den ikke med. `recordPresence` tæller ikke
  minutter under en visning. `listActivity` viser rækkerne (med mærket).
- **Guides** (`getOnboarding`, `markSystemStarted/Completed/Closed`): under en visning gemmes
  fremdriften på den rigtige bruger under nøglen `va:<rolle>:<system>`. Demoen viser derfor
  rundturen som en ny bruger i rollen ville se den, og superadminens egne guides markeres ikke.
  `getOnboarding` returnerer kun visningens rækker (med almindeligt slug) under en visning og
  ellers kun de egne. `getOnboardingForUsers` (lærerens oversigt) viser aldrig visnings-rækker.
- Alt dette sker centralt i pakken; apps skal ikke gøre noget ekstra.

## Udrulning i en app (3 trin)

1. **Rollen**: der hvor appen i dag bestemmer brugerens rolle i den aktive skole, så send den
   rigtige rolle gennem `getViewAs` (eller `getEffectiveRole`) og brug resultatet i resten af
   forespørgslen (adgang, menuer, rejse/guides, `role` til `recordActivity`):

   ```ts
   import { getViewAs } from "@simulant/auth/view-as-server"; // også fra "@simulant/auth/server"
   import { headers } from "next/headers";

   const h = await headers();
   const session = await getSafeSession(h);              // fuld session (session.session.id + user)
   const realRole = /* appens nuværende logik, fx member.role i aktiv skole */;
   const va = await getViewAs({ session, realRole, headers: h });
   const role = va.role;                                 // brug denne overalt
   // va.canViewAs / va.viewAsRole til topbaren
   ```

   Kort form: `const role = await getEffectiveRole(session, realRole, h)`.
   Har appen et separat "er superadmin"-flag (fx `isSuperadmin` fra admin-teamet), så sæt det til
   `false`, når `va.viewAsRole` er sat, og kun overlay rollen, hvis flaget ellers gav ekstra adgang.
   Sessionen skal have `session.id` og `user.id` (og gerne `user.role`); har appen kun bruger-id,
   så hent sessionen med `getSafeSession`/`auth.api.getSession` i rollefunktionen.

2. **UI**: læg banneret i root-layoutet (øverst, så det står på alle sider) og vælgeren i
   brugermenuen eller toppen af sidebaren (client components, ingen ekstra afhængigheder):

   ```tsx
   import { ViewAsBanner, ViewAsSwitcher } from "@simulant/auth/view-as";
   <ViewAsBanner canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} />   // "Du ser Simulant som Elev · Tilbage til superadmin"
   <ViewAsSwitcher canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} compact />
   ```

   Begge viser intet for andre end superadmins (banneret kun under en visning). Uden props
   spørger de selv login-værten (`GET /api/auth/view-as`, kræver at appens origin står i
   `trustedOrigins`). Skift kalder POST og genindlæser siden. Login-værten læses fra
   `NEXT_PUBLIC_BETTER_AUTH_URL` (standard `https://login.simulant.shop`); kan overstyres med `authUrl`.

   Apps med et separat superadmin-flag (fx `isPlatformSuperadmin`) bruger
   `getAppViewAs({ session, memberRole, isSuperadmin, headers })`: under en visning giver den
   præcis visningens rolle (også i skoler, hvor superadminen ikke er medlem) og `isSuperadmin: false`.

3. **Lockfilen**: `bun update @simulant/auth` (eller `bun add github:Simulantshop/simulant-auth#main`)
   og commit `bun.lock`.

## Migration

`drizzle/0005_view_as.sql` (idempotent) eller `node scripts/create-view-as-table.cjs` (samme
`view_as`-tabel, kun additivt). Indtil tabellen findes, opfører alt sig som før: endpointet svarer
503, og apps får brugerens egen rolle.
