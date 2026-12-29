# Elevaktivitet (fælles for alle apps)

`@simulant/auth/activity` er én fælles log over, hvad elever laver på tværs af
Simulant-apps. My Simulant viser den som **Min fremgang** (eleven) og **Elever**
(Vejleder, Elevansvarlig, Superadmin). Tabellerne `activity_event` og
`activity_presence` ligger i auth-DB'en og gemmes for altid.

| Modul | Indhold |
| --- | --- |
| `@simulant/auth/activity` | `recordActivity`, `recordPresence`, `getAppStats`, `listActivity`, `activityByDay`, `lastSignInByUser` (server) |
| `@simulant/auth/activity-logic` | Ren logik: `appProgress`, `leaderboard`, `score`, `isInactive` (`INACTIVE_AFTER_DAYS = 60`), `PRESENCE_MIN_GAP_MS` |
| `@simulant/auth/activity-catalog` | `ACTIVITY_CATALOG`: nøglehandlinger pr. app (én fil pr. app i `src/activity-catalog/`) |

Logning må aldrig bryde det, der logges: begge funktioner fanger selv fejl.

## 1. Handlinger

Kald `recordActivity` server-side, når eleven har gjort noget væsentligt
(oprettet, sendt, godkendt, betalt, slettet …), efter at handlingen lykkedes:

```ts
import { recordActivity } from "@simulant/auth/activity";

await recordActivity({
  app: "nordbank",                 // app-slug som i Console-entitlements
  action: "transfer.sent",         // "<entitet>.<verbum>", små bogstaver
  userId: user.id,
  userEmail: user.email,
  userName: user.name,
  organizationId: org.id,          // aktiv skole
  role,                            // student, workspace_admin …
  target: { type: "transfer", id: t.id, label: "Husleje december" },
  metadata: { amount: 1250 },      // aldrig kodeord, kortnumre, CPR, tokens
  sessionId: session.session.id,   // "Vis som rolle" gælder så kun i netop denne session
});
```

Skal handlingen tælle som nøglehandling i fremgangen, så tilføj den i
`src/activity-catalog/<app>.ts` med præcis samme `action`-navn.

## 2. Tilstedeværelse (presence)

Minutter i en app måles med et lille signal fra browseren hvert 60. sekund,
mens fanen er synlig. Serveren læser selv sessionen; klienten sender ingen
bruger- eller skole-id. Hvert signal, der kommer mindst `PRESENCE_MIN_GAP_MS`
(55 s) efter det forrige talte, tæller ét minut, så flere faner ikke giver
flere minutter.

Referencen er My Simulant (kopiér de to filer og ret `APP`):

- `src/app/api/activity/presence/route.ts` (simulant-my)
- `src/components/presence-ping.tsx` (simulant-my)

Route (Next.js App Router):

```ts
import { NextResponse } from "next/server";
import { resolveWorkspace } from "@simulant/auth/server";
import { recordPresence } from "@simulant/auth/activity";

const APP = "my"; // ret til appens slug

export async function POST(req: Request) {
  const ws = await resolveWorkspace({ headers: req.headers });
  if (!ws.user) return new NextResponse(null, { status: 401 });
  await recordPresence({ app: APP, userId: ws.user.id, organizationId: ws.org?.id ?? null });
  return new NextResponse(null, { status: 204 });
}
```

Klient (monteres én gang i layoutet, kun for loggede ind):

```tsx
"use client";
import { useEffect } from "react";

export function PresencePing({ endpoint = "/api/activity/presence", everyMs = 60_000 }) {
  useEffect(() => {
    let last = 0;
    const ping = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < everyMs - 5_000) return;
      last = Date.now();
      void fetch(endpoint, { method: "POST", credentials: "same-origin", keepalive: true }).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, everyMs);
    document.addEventListener("visibilitychange", ping);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", ping); };
  }, [endpoint, everyMs]);
  return null;
}
```

`recordPresence` tager også `sessionId`. Uden den slås "Vis som rolle" op på tværs af brugerens
sessioner, så en demo på én computer også mærker arbejdet på en anden.

Husk at undtage routen fra login-proxyen, hvis den sender anonyme videre
(den svarer selv 401).

## 3. Læsning og adgang

- `getAppStats(orgId, userId?)` giver tal pr. (bruger, app); `appProgress`
  regner dækning af nøglehandlinger (gjort/mangler). Et tomt katalog giver
  `coverage: null` og skal vises pænt.
- `leaderboard` udelader elever uden aktivitet i mere end 60 dage; de vises
  kun som "Inaktive".
- Adgang tjekkes altid server-side i den app, der viser tallene: en elev ser
  kun sine egne detaljer (ranglisten kun navn, point og placering); Vejleder,
  Elevansvarlig og Superadmin ser alle elever på den aktive skole.
