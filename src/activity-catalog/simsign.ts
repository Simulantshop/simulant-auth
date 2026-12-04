import type { AppCatalog } from "../activity-logic";

/** SimSign: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-simsign. */
export const simsign: AppCatalog = {
  app: "simsign",
  name: "SimSign",
  keyActions: [
    { action: "contract.created", label: "Opret en kontrakt fra en skabelon" },
    { action: "contract.uploaded", label: "Upload en PDF-kontrakt" },
    { action: "contract.edited", label: "Redigér en kontrakt" },
    { action: "contract.recipient_chosen", label: "Vælg modtager af en kontrakt" },
    { action: "contract.sent", label: "Send en kontrakt til underskrift" },
    { action: "contract.signed", label: "Underskriv en kontrakt" },
    { action: "contract.reminded", label: "Send en påmindelse om underskrift" },
    { action: "contract.declined", label: "Afvis at underskrive en kontrakt" },
    { action: "template.created", label: "Opret en kontraktskabelon" },
  ],
};
