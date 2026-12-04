import type { AppCatalog } from "../activity-logic";

/** NemRefusion: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-nemrefusion. */
export const nemrefusion: AppCatalog = {
  app: "nemrefusion",
  name: "NemRefusion",
  keyActions: [
    { action: "reporting.draft_saved", label: "Gem en anmeldelse som kladde" },
    { action: "sickness.reported", label: "Anmeld sygefravær (DP201)" },
    { action: "parental_leave.reported", label: "Anmeld barsel (DP200)" },
    { action: "reporting.reference_updated", label: "Tilføj din egen reference på en sag" },
    { action: "case.attachment_uploaded", label: "Vedhæft dokumentation til en sag" },
    { action: "case.replied", label: "Svar kommunen på en sag" },
    { action: "case.follow_up_sent", label: "Send en opfølgning til kommunen" },
    { action: "case.appealed", label: "Klag over en afgørelse" },
  ],
};
