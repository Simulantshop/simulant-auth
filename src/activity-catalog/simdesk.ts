import type { AppCatalog } from "../activity-logic";

/** SimDesk: navnene logges via src/lib/activity.ts og activity-map.ts i simdesk-app. */
export const simdesk: AppCatalog = {
  app: "simdesk",
  name: "SimDesk",
  keyActions: [
    { action: "ticket.claimed", label: "Tag en sag", guide: "https://manual.simulant.shop/student/simdesk/besvar-ticket" },
    { action: "ticket.replied", label: "Svar en kunde", guide: "https://manual.simulant.shop/student/simdesk/besvar-ticket" },
    { action: "ticket.closed", label: "Luk en sag", guide: "https://manual.simulant.shop/student/simdesk/statushaandtering" },
    { action: "ticket.reopened", label: "Genåbn en sag", guide: "https://manual.simulant.shop/student/simdesk/statushaandtering" },
    { action: "ticket.moved", label: "Flyt en sag til en mappe", guide: "https://manual.simulant.shop/student/simdesk/prioritet-og-mapper" },
    { action: "ticket.priority_changed", label: "Skift prioritet på en sag", guide: "https://manual.simulant.shop/student/simdesk/prioritet-og-mapper" },
    { action: "ticket.evaluated", label: "Få en sag evalueret", guide: "https://manual.simulant.shop/student/simdesk/evaluering-og-feedback" },
    { action: "ticket.composed", label: "Skriv en ny mail til en kunde", guide: "https://manual.simulant.shop/student/simdesk/beskeder" },
    { action: "supplier.contacted", label: "Kontakt en leverandør", guide: "https://manual.simulant.shop/student/simdesk/leverandor-beskeder" },
    { action: "contact.created", label: "Opret en kontakt", guide: "https://manual.simulant.shop/student/simdesk/kundepanel" },
    { action: "call.answered", label: "Tag et kundeopkald", guide: "https://manual.simulant.shop/student/simdesk/opkald" },
    { action: "lead.claimed", label: "Tag et salgslead", guide: "https://manual.simulant.shop/student/simdesk/opsoeg-salg" },
    { action: "deal.mailed", label: "Skriv til en kunde i et salgsforløb", guide: "https://manual.simulant.shop/student/simdesk/opsoeg-salg" },
    { action: "deal.called", label: "Ring til en kunde i et salgsforløb", guide: "https://manual.simulant.shop/student/simdesk/opsoeg-salg" },
    { action: "deal.quote_sent", label: "Send et tilbud", guide: "https://manual.simulant.shop/student/simdesk/opsoeg-salg" },
    { action: "deal.evaluated", label: "Få et salgsforløb evalueret", guide: "https://manual.simulant.shop/student/simdesk/opsoeg-salg" },
    { action: "thread.message_sent", label: "Skriv til en anden skole", guide: "https://manual.simulant.shop/student/simdesk/beskeder" },
  ],
};
