import type { AppCatalog } from "../activity-logic";

/** SimSign: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-simsign. */
export const simsign: AppCatalog = {
  app: "simsign",
  name: "SimSign",
  keyActions: [
    { action: "contract.created", label: "Opret en kontrakt fra en skabelon", guide: "https://manual.simulant.shop/student/simsign/send-og-underskriv" },
    { action: "contract.uploaded", label: "Upload en PDF-kontrakt", guide: "https://manual.simulant.shop/student/simsign/send-og-underskriv" },
    { action: "contract.edited", label: "Redigér en kontrakt", guide: "https://manual.simulant.shop/student/simsign/felter" },
    { action: "contract.recipient_chosen", label: "Vælg modtager af en kontrakt", guide: "https://manual.simulant.shop/student/simsign/modtagere" },
    { action: "contract.sent", label: "Send en kontrakt til underskrift", guide: "https://manual.simulant.shop/student/simsign/send-og-underskriv" },
    { action: "contract.signed", label: "Underskriv en kontrakt", guide: "https://manual.simulant.shop/student/simsign/signaturmetoder" },
    { action: "contract.reminded", label: "Send en påmindelse om underskrift", guide: "https://manual.simulant.shop/student/simsign/paamindelse" },
    { action: "contract.declined", label: "Afvis at underskrive en kontrakt", guide: "https://manual.simulant.shop/student/simsign/send-og-underskriv" },
    { action: "template.created", label: "Opret en kontraktskabelon", guide: "https://manual.simulant.shop/student/simsign/skabeloner" },
  ],
};
