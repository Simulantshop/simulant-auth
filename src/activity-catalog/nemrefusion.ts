import type { AppCatalog } from "../activity-logic";

/** NemRefusion: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-nemrefusion. */
export const nemrefusion: AppCatalog = {
  app: "nemrefusion",
  name: "NemRefusion",
  keyActions: [
    { action: "reporting.draft_saved", label: "Gem en anmeldelse som kladde", guide: "https://manual.simulant.shop/student/nemrefusion/indberet-fravaer" },
    { action: "sickness.reported", label: "Anmeld sygefravær (DP201)", guide: "https://manual.simulant.shop/student/nemrefusion/sygdom" },
    { action: "parental_leave.reported", label: "Anmeld barsel (DP200)", guide: "https://manual.simulant.shop/student/nemrefusion/barsel" },
    { action: "reporting.reference_updated", label: "Tilføj din egen reference på en sag", guide: "https://manual.simulant.shop/student/nemrefusion/mine-sager" },
    { action: "case.attachment_uploaded", label: "Vedhæft dokumentation til en sag", guide: "https://manual.simulant.shop/student/nemrefusion/manglende-dokumentation" },
    { action: "case.replied", label: "Svar kommunen på en sag", guide: "https://manual.simulant.shop/student/nemrefusion/beskeder" },
    { action: "case.follow_up_sent", label: "Send en opfølgning til kommunen", guide: "https://manual.simulant.shop/student/nemrefusion/beskeder" },
    { action: "case.appealed", label: "Klag over en afgørelse", guide: "https://manual.simulant.shop/student/nemrefusion/timing" },
  ],
};
