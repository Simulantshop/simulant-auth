import type { AppCatalog } from "../activity-logic";

/** Task: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-task. */
export const task: AppCatalog = {
  app: "task",
  name: "Task",
  keyActions: [
    { action: "task.created", label: "Opret en opgave" },
    { action: "task.assigned", label: "Tildel en opgave til en kollega" },
    { action: "task.updated", label: "Redigér en opgave" },
    { action: "task.status_changed", label: "Skift status på en opgave" },
    { action: "task.moved", label: "Flyt en opgave på tavlen" },
    { action: "task.checklist_item_done", label: "Afkryds et punkt på en tjekliste" },
    { action: "task.commented", label: "Skriv en kommentar på en opgave" },
    { action: "task.snoozed", label: "Udskyd en opgave" },
    { action: "task.completed", label: "Afslut en opgave" },
    { action: "project.created", label: "Opret et projekt" },
    { action: "order.assigned", label: "Fordel ordrer" },
    { action: "order.status_changed", label: "Skift status på en ordre" },
    { action: "order.missing_items_set", label: "Markér manglende varer på en ordre" },
    { action: "order.completed", label: "Færdigmeld en ordre" },
    { action: "order.day_transferred", label: "Overfør dagens arbejde til en anden dag" },
    { action: "ticket.assigned", label: "Fordel sager fra SimDesk" },
    { action: "ticket.completed", label: "Færdigmeld en sag" },
  ],
};
