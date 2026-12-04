import type { AppCatalog } from "../activity-logic";

/** EF Forsikring: audit-navnene (policy.*, damage.*) spejles via src/lib/activity.ts i simulant-insurance. */
export const insurance: AppCatalog = {
  app: "insurance",
  name: "EF Forsikring",
  keyActions: [
    { action: "product.terms_downloaded", label: "Læs betingelserne for en forsikring, før I tegner den" },
    { action: "vehicle.looked_up", label: "Slå en nummerplade op i Motorregistret" },
    { action: "policy.create", label: "Tegn en forsikring" },
    { action: "policy.bundle_discount_reached", label: "Opnå samlerabat med mindst tre aktive policer" },
    { action: "policy.terms_downloaded", label: "Hent jeres police med betingelser som PDF" },
    { action: "policy.cancel", label: "Opsig en police" },
    { action: "damage.report", label: "Anmeld en skade" },
    { action: "damage.images_attached", label: "Vedhæft billeder til en skadesanmeldelse" },
    { action: "damage.answer", label: "Svar på sagsbehandlerens spørgsmål til en skade" },
    { action: "damage.complaint", label: "Klag over en afgørelse" },
  ],
};
