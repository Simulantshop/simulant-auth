import type { AppCatalog } from "../activity-logic";

/** Shipping: navnene er Shippings audit-handlinger (src/lib/audit.ts → src/lib/activity.ts i simulant-shipping). */
export const shipping: AppCatalog = {
  app: "shipping",
  name: "Shipping",
  keyActions: [
    { action: "shipment.created", label: "Opret en forsendelse med fragtlabel", guide: "https://manual.simulant.shop/student/shipping/lav-label" },
    { action: "shipment.label_downloaded", label: "Hent en fragtlabel som PDF", guide: "https://manual.simulant.shop/student/shipping/lav-label" },
    { action: "shipments.bulk_imported", label: "Importér forsendelser fra en CSV-fil", guide: "https://manual.simulant.shop/student/shipping/bulk-import" },
    { action: "shipment.return_created", label: "Lav en returlabel", guide: "https://manual.simulant.shop/student/shipping/lav-label" },
    { action: "shipment.cancelled", label: "Annullér en forsendelse", guide: "https://manual.simulant.shop/student/shipping/lav-label" },
    { action: "shipments.bulk_cancelled", label: "Annullér flere forsendelser på én gang", guide: "https://manual.simulant.shop/student/shipping/forsendelser" },
    { action: "shipment.reflection_saved", label: "Skriv en refleksion over dit fragtvalg", guide: "https://manual.simulant.shop/student/shipping/forsendelser" },
    { action: "manifest.downloaded", label: "Hent dagens manifest til afhentning", guide: "https://manual.simulant.shop/student/shipping/manifest" },
    { action: "shipments.exported", label: "Eksportér forsendelser til CSV", guide: "https://manual.simulant.shop/student/shipping/forsendelser" },
    { action: "pickup.booked", label: "Bestil afhentning hos fragtfirmaet", guide: "https://manual.simulant.shop/student/shipping/forsendelser" },
    { action: "pickup.cancelled", label: "Annullér en bestilt afhentning", guide: "https://manual.simulant.shop/student/shipping/forsendelser" },
  ],
};
