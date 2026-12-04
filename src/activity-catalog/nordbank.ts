import type { AppCatalog } from "../activity-logic";

/** Nordbank: navnene er Nordbanks audit-handlinger (src/lib/activity-map.ts). */
export const nordbank: AppCatalog = {
  app: "nordbank",
  name: "Nordbank",
  keyActions: [
    { action: "account.create", label: "Opret en konto", guide: "https://manual.simulant.shop/student/nordbank/konti" },
    { action: "account.rename", label: "Omdøb en konto", guide: "https://manual.simulant.shop/student/nordbank/konti" },
    { action: "transfer.execute", label: "Lav en overførsel", guide: "https://manual.simulant.shop/student/nordbank/overfoer-penge" },
    { action: "transfer.salary", label: "Udbetal løn", guide: "https://manual.simulant.shop/student/nordbank/kontonummer-og-loen" },
    { action: "transfer.scheduled", label: "Planlæg en overførsel til en senere dato", guide: "https://manual.simulant.shop/student/nordbank/overforsler" },
    { action: "transfer.standing_order_created", label: "Opret en fast overførsel", guide: "https://manual.simulant.shop/student/nordbank/overforsler" },
    { action: "upcoming.create", label: "Opret en kommende betaling", guide: "https://manual.simulant.shop/student/nordbank/udbakke" },
    { action: "upcoming.approve", label: "Godkend en betaling", guide: "https://manual.simulant.shop/student/nordbank/godkend-og-betal" },
    { action: "upcoming.pay", label: "Betal en kommende betaling", guide: "https://manual.simulant.shop/student/nordbank/godkend-og-betal" },
    { action: "fikort.post", label: "Betal et FI-kort", guide: "https://manual.simulant.shop/student/nordbank/betal-regning-med-fi-kort" },
    { action: "card.create", label: "Bestil et betalingskort", guide: "https://manual.simulant.shop/student/nordbank/kort" },
    { action: "card.restrictions_update", label: "Sæt beløbsgrænser på et kort", guide: "https://manual.simulant.shop/student/nordbank/kort" },
    { action: "transaction.flag", label: "Markér en postering til opfølgning", guide: "https://manual.simulant.shop/student/nordbank/posteringer" },
    { action: "bank.loan", label: "Optag et lån", guide: "https://manual.simulant.shop/student/nordbank/laan" },
    { action: "refund_request.approved", label: "Godkend en kreditnota fra en butik", guide: "https://manual.simulant.shop/student/nordbank/tilbagebetaling" },
  ],
};
