import type { AppCatalog } from "../activity-logic";

/** SimPOS: navnene logges via run() i src/app/actions*.ts og src/lib/activity-map.ts i simulant-pos. */
export const pos: AppCatalog = {
  app: "pos",
  name: "SimPOS",
  keyActions: [
    { action: "shift.opened", label: "Åbn kassen (start en vagt)", guide: "https://manual.simulant.shop/student/simpos/aabn-kassen" },
    { action: "sale.completed", label: "Gennemfør et salg", guide: "https://manual.simulant.shop/student/simpos/saelg" },
    { action: "sale.refunded", label: "Lav en returnering", guide: "https://manual.simulant.shop/student/simpos/retur" },
    { action: "sale.parked", label: "Parkér et salg", guide: "https://manual.simulant.shop/student/simpos/saelg" },
    { action: "sale.line_voided", label: "Annullér en vare på bonen", guide: "https://manual.simulant.shop/student/simpos/saelg" },
    { action: "shift.cash_moved", label: "Registrér en kassebevægelse", guide: "https://manual.simulant.shop/student/simpos/luk-kassen" },
    { action: "shift.x_report", label: "Tag en X-rapport", guide: "https://manual.simulant.shop/student/simpos/luk-kassen" },
    { action: "shift.closed", label: "Luk kassen med kasseafstemning", guide: "https://manual.simulant.shop/student/simpos/luk-kassen" },
    { action: "customer.created", label: "Opret en kunde", guide: "https://manual.simulant.shop/student/simpos" },
    { action: "quote.saved", label: "Lav et tilbud", guide: "https://manual.simulant.shop/student/simpos" },
    { action: "product.saved", label: "Opret eller ret en vare", guide: "https://manual.simulant.shop/student/simpos/varer" },
    { action: "stock.adjusted", label: "Regulér lageret", guide: "https://manual.simulant.shop/student/simpos/varer" },
    { action: "promotion.saved", label: "Opret en kampagne", guide: "https://manual.simulant.shop/student/simpos" },
    { action: "purchase_order.created", label: "Lav en indkøbsordre", guide: "https://manual.simulant.shop/student/simpos" },
    { action: "purchase_order.received", label: "Modtag varer fra en leverandør", guide: "https://manual.simulant.shop/student/simpos" },
    { action: "pickup.created", label: "Opret en afhentningsordre", guide: "https://manual.simulant.shop/student/simpos" },
    { action: "staff.clock_stamped", label: "Stempel ind eller ud" },
  ],
};
