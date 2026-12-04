import type { AppCatalog } from "../activity-logic";

/** Forhandler: navnene logges via apps/storefront/src/lib/activity.ts og activity-map.ts i simulant-forhandler. */
export const forhandler: AppCatalog = {
  app: "forhandler",
  name: "Forhandler",
  keyActions: [
    { action: "order.placed", label: "Afgiv en ordre hos leverandøren", guide: "https://manual.simulant.shop/student/forhandler/checkout" },
    { action: "requisition.created", label: "Send en rekvisition til godkendelse", guide: "https://manual.simulant.shop/student/forhandler/b2b" },
    { action: "requisition.approved", label: "Godkend en rekvisition", guide: "https://manual.simulant.shop/student/forhandler/b2b" },
    { action: "quote.requested", label: "Bed om et tilbud", guide: "https://manual.simulant.shop/student/forhandler/b2b" },
    { action: "quote.accepted", label: "Acceptér et tilbud", guide: "https://manual.simulant.shop/student/forhandler/produkter-og-tilbud" },
    { action: "return.requested", label: "Opret en reklamation", guide: "https://manual.simulant.shop/student/forhandler/ordrer" },
    { action: "purchase_list.created", label: "Opret en indkøbsliste", guide: "https://manual.simulant.shop/student/forhandler/b2b" },
    { action: "supplier.contacted", label: "Kontakt leverandøren", guide: "https://manual.simulant.shop/student/forhandler" },
    { action: "company.created", label: "Opret firmaet som kunde", guide: "https://manual.simulant.shop/student/forhandler/b2b" },
    { action: "company.colleague_invited", label: "Invitér en kollega til firmakontoen", guide: "https://manual.simulant.shop/student/forhandler/b2b" },
  ],
};
