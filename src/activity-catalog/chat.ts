import type { AppCatalog } from "../activity-logic";

/** Chat: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-chat. */
export const chat: AppCatalog = {
  app: "chat",
  name: "Chat",
  keyActions: [
    { action: "question.asked", label: "Stil et spørgsmål til hjælpe-chatten", guide: "https://manual.simulant.shop/student/manual" },
    { action: "conversation.started", label: "Start en ny samtale med hjælpe-chatten", guide: "https://manual.simulant.shop/student/manual" },
    { action: "answer.rated", label: "Bedøm et svar fra hjælpe-chatten" },
    { action: "conversation.deleted", label: "Slet en samtale" },
  ],
};
