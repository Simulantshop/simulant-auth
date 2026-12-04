import type { AppCatalog } from "../activity-logic";

/**
 * EF Forsikring: audit-navnene (policy.*, damage.*) spejles via src/lib/activity.ts i simulant-insurance.
 * App-slug "efforsikring" = My Simulants slug og skolens entitlement.
 */
export const insurance: AppCatalog = {
  app: "efforsikring",
  name: "EF Forsikring",
  keyActions: [
    { action: "product.terms_downloaded", label: "Læs betingelserne for en forsikring, før I tegner den", guide: "https://manual.simulant.shop/student/efforsikring/tegn-forsikring" },
    { action: "vehicle.looked_up", label: "Slå en nummerplade op i Motorregistret", guide: "https://manual.simulant.shop/student/efforsikring/tegn-forsikring" },
    { action: "policy.create", label: "Tegn en forsikring", guide: "https://manual.simulant.shop/student/efforsikring/tegn-forsikring" },
    { action: "policy.bundle_discount_reached", label: "Opnå samlerabat med mindst tre aktive policer", guide: "https://manual.simulant.shop/student/efforsikring/tegn-forsikring" },
    { action: "policy.terms_downloaded", label: "Hent jeres police med betingelser som PDF", guide: "https://manual.simulant.shop/student/efforsikring/policer" },
    { action: "policy.cancel", label: "Opsig en police", guide: "https://manual.simulant.shop/student/efforsikring/policer" },
    { action: "damage.report", label: "Anmeld en skade", guide: "https://manual.simulant.shop/student/efforsikring/anmeld-skade" },
    { action: "damage.images_attached", label: "Vedhæft billeder til en skadesanmeldelse", guide: "https://manual.simulant.shop/student/efforsikring/anmeld-skade" },
    { action: "damage.answer", label: "Svar på sagsbehandlerens spørgsmål til en skade", guide: "https://manual.simulant.shop/student/efforsikring/skader" },
    { action: "damage.complaint", label: "Klag over en afgørelse", guide: "https://manual.simulant.shop/student/efforsikring/skader" },
  ],
};
