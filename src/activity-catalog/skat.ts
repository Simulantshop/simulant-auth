import type { AppCatalog } from "../activity-logic";

/** SKAT: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-skat (skat-app). */
export const skat: AppCatalog = {
  app: "skat",
  name: "SKAT",
  keyActions: [
    { action: "moms.reported", label: "Indberet moms", guide: "https://manual.simulant.shop/student/skat/moms" },
    { action: "askat.reported", label: "Indberet A-skat", guide: "https://manual.simulant.shop/student/skat/askat" },
    { action: "ambidrag.reported", label: "Indberet AM-bidrag", guide: "https://manual.simulant.shop/student/skat/ambidrag" },
    { action: "atp.reported", label: "Indberet ATP", guide: "https://manual.simulant.shop/student/skat/atp" },
    { action: "selskabsskat.reported", label: "Indberet selskabsskat", guide: "https://manual.simulant.shop/student/skat/selskabsskat" },
    { action: "report.cancelled", label: "Tilbagekald en indberetning", guide: "https://manual.simulant.shop/student/skat/kvittering" },
    { action: "overpayment.refunded", label: "Få en overbetaling tilbagebetalt", guide: "https://manual.simulant.shop/student/skat/skattekontoen" },
    { action: "frequency.changed", label: "Skift indberetningsfrekvens", guide: "https://manual.simulant.shop/student/skat/profil" },
    { action: "notification.recipients_updated", label: "Vælg modtagere af påmindelser", guide: "https://manual.simulant.shop/student/skat/profil" },
  ],
};
