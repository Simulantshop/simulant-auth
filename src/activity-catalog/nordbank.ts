import type { AppCatalog } from "../activity-logic";

/** Nordbank: navnene er Nordbanks audit-handlinger (src/lib/activity-map.ts). */
export const nordbank: AppCatalog = {
  app: "nordbank",
  name: "Nordbank",
  keyActions: [
    { action: "account.create", label: "Opret en konto" },
    { action: "account.rename", label: "Omdøb en konto" },
    { action: "transfer.execute", label: "Lav en overførsel" },
    { action: "transfer.salary", label: "Udbetal løn" },
    { action: "transfer.scheduled", label: "Planlæg en overførsel til en senere dato" },
    { action: "transfer.standing_order_created", label: "Opret en fast overførsel" },
    { action: "upcoming.create", label: "Opret en kommende betaling" },
    { action: "upcoming.approve", label: "Godkend en betaling" },
    { action: "upcoming.pay", label: "Betal en kommende betaling" },
    { action: "fikort.post", label: "Betal et FI-kort" },
    { action: "card.create", label: "Bestil et betalingskort" },
    { action: "card.restrictions_update", label: "Sæt beløbsgrænser på et kort" },
    { action: "transaction.flag", label: "Markér en postering til opfølgning" },
    { action: "bank.loan", label: "Optag et lån" },
    { action: "refund_request.approved", label: "Godkend en kreditnota fra en butik" },
  ],
};
