import type { AppCatalog } from "../activity-logic";

/** SKAT: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-skat (skat-app). */
export const skat: AppCatalog = {
  app: "skat",
  name: "SKAT",
  keyActions: [
    { action: "moms.reported", label: "Indberet moms" },
    { action: "askat.reported", label: "Indberet A-skat" },
    { action: "ambidrag.reported", label: "Indberet AM-bidrag" },
    { action: "atp.reported", label: "Indberet ATP" },
    { action: "selskabsskat.reported", label: "Indberet selskabsskat" },
    { action: "report.cancelled", label: "Tilbagekald en indberetning" },
    { action: "overpayment.refunded", label: "Få en overbetaling tilbagebetalt" },
    { action: "frequency.changed", label: "Skift indberetningsfrekvens" },
    { action: "notification.recipients_updated", label: "Vælg modtagere af påmindelser" },
  ],
};
