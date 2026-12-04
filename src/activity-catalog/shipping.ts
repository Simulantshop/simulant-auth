import type { AppCatalog } from "../activity-logic";

/** Shipping: navnene er Shippings audit-handlinger (src/lib/audit.ts → src/lib/activity.ts i simulant-shipping). */
export const shipping: AppCatalog = {
  app: "shipping",
  name: "Shipping",
  keyActions: [
    { action: "shipment.created", label: "Opret en forsendelse med fragtlabel" },
    { action: "shipment.label_downloaded", label: "Hent en fragtlabel som PDF" },
    { action: "shipments.bulk_imported", label: "Importér forsendelser fra en CSV-fil" },
    { action: "shipment.return_created", label: "Lav en returlabel" },
    { action: "shipment.cancelled", label: "Annullér en forsendelse" },
    { action: "shipments.bulk_cancelled", label: "Annullér flere forsendelser på én gang" },
    { action: "shipment.reflection_saved", label: "Skriv en refleksion over dit fragtvalg" },
    { action: "manifest.downloaded", label: "Hent dagens manifest til afhentning" },
    { action: "shipments.exported", label: "Eksportér forsendelser til CSV" },
  ],
};
