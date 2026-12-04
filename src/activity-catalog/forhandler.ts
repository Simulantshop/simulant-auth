import type { AppCatalog } from "../activity-logic";

/** Forhandler: navnene logges via apps/storefront/src/lib/activity.ts og activity-map.ts i simulant-forhandler. */
export const forhandler: AppCatalog = {
  app: "forhandler",
  name: "Forhandler",
  keyActions: [
    { action: "order.placed", label: "Afgiv en ordre hos leverandøren" },
    { action: "requisition.created", label: "Send en rekvisition til godkendelse" },
    { action: "requisition.approved", label: "Godkend en rekvisition" },
    { action: "quote.requested", label: "Bed om et tilbud" },
    { action: "quote.accepted", label: "Acceptér et tilbud" },
    { action: "return.requested", label: "Opret en reklamation" },
    { action: "purchase_list.created", label: "Opret en indkøbsliste" },
    { action: "supplier.contacted", label: "Kontakt leverandøren" },
    { action: "company.created", label: "Opret firmaet som kunde" },
    { action: "company.colleague_invited", label: "Invitér en kollega til firmakontoen" },
  ],
};
