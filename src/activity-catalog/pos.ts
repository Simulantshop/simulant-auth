import type { AppCatalog } from "../activity-logic";

/** SimPOS: navnene logges via run() i src/app/actions*.ts og src/lib/activity-map.ts i simulant-pos. */
export const pos: AppCatalog = {
  app: "pos",
  name: "SimPOS",
  keyActions: [
    { action: "shift.opened", label: "Åbn kassen (start en vagt)" },
    { action: "sale.completed", label: "Gennemfør et salg" },
    { action: "sale.refunded", label: "Lav en returnering" },
    { action: "sale.parked", label: "Parkér et salg" },
    { action: "sale.line_voided", label: "Annullér en vare på bonen" },
    { action: "shift.cash_moved", label: "Registrér en kassebevægelse" },
    { action: "shift.x_report", label: "Tag en X-rapport" },
    { action: "shift.closed", label: "Luk kassen med kasseafstemning" },
    { action: "customer.created", label: "Opret en kunde" },
    { action: "quote.saved", label: "Lav et tilbud" },
    { action: "product.saved", label: "Opret eller ret en vare" },
    { action: "stock.adjusted", label: "Regulér lageret" },
    { action: "promotion.saved", label: "Opret en kampagne" },
    { action: "purchase_order.created", label: "Lav en indkøbsordre" },
    { action: "purchase_order.received", label: "Modtag varer fra en leverandør" },
    { action: "pickup.created", label: "Opret en afhentningsordre" },
    { action: "staff.clock_stamped", label: "Stempel ind eller ud" },
  ],
};
