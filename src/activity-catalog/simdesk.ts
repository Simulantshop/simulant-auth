import type { AppCatalog } from "../activity-logic";

/** SimDesk: navnene logges via src/lib/activity.ts og activity-map.ts i simdesk-app. */
export const simdesk: AppCatalog = {
  app: "simdesk",
  name: "SimDesk",
  keyActions: [
    { action: "ticket.claimed", label: "Tag en sag" },
    { action: "ticket.replied", label: "Svar en kunde" },
    { action: "ticket.closed", label: "Luk en sag" },
    { action: "ticket.reopened", label: "Genåbn en sag" },
    { action: "ticket.moved", label: "Flyt en sag til en mappe" },
    { action: "ticket.priority_changed", label: "Skift prioritet på en sag" },
    { action: "ticket.evaluated", label: "Få en sag evalueret" },
    { action: "ticket.composed", label: "Skriv en ny mail til en kunde" },
    { action: "supplier.contacted", label: "Kontakt en leverandør" },
    { action: "contact.created", label: "Opret en kontakt" },
    { action: "call.answered", label: "Tag et kundeopkald" },
    { action: "lead.claimed", label: "Tag et salgslead" },
    { action: "deal.mailed", label: "Skriv til en kunde i et salgsforløb" },
    { action: "deal.called", label: "Ring til en kunde i et salgsforløb" },
    { action: "deal.quote_sent", label: "Send et tilbud" },
    { action: "deal.evaluated", label: "Få et salgsforløb evalueret" },
    { action: "thread.message_sent", label: "Skriv til en anden skole" },
  ],
};
