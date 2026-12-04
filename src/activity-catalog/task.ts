import type { AppCatalog } from "../activity-logic";

/** Task: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-task. */
export const task: AppCatalog = {
  app: "task",
  name: "Task",
  keyActions: [
    { action: "task.created", label: "Opret en opgave", guide: "https://manual.simulant.shop/student/task/tilfoej-opgave" },
    { action: "task.assigned", label: "Tildel en opgave til en kollega", guide: "https://manual.simulant.shop/student/task/tilfoej-opgave" },
    { action: "task.updated", label: "Redigér en opgave", guide: "https://manual.simulant.shop/student/task/find-loes-aflever" },
    { action: "task.status_changed", label: "Skift status på en opgave", guide: "https://manual.simulant.shop/student/task/find-loes-aflever" },
    { action: "task.moved", label: "Flyt en opgave på tavlen", guide: "https://manual.simulant.shop/student/task/tavle" },
    { action: "task.checklist_item_done", label: "Afkryds et punkt på en tjekliste", guide: "https://manual.simulant.shop/student/task/find-loes-aflever" },
    { action: "task.commented", label: "Skriv en kommentar på en opgave", guide: "https://manual.simulant.shop/student/task/find-loes-aflever" },
    { action: "task.snoozed", label: "Udskyd en opgave", guide: "https://manual.simulant.shop/student/task/find-loes-aflever" },
    { action: "task.completed", label: "Afslut en opgave", guide: "https://manual.simulant.shop/student/task/find-loes-aflever" },
    { action: "project.created", label: "Opret et projekt", guide: "https://manual.simulant.shop/student/task/projekter" },
    { action: "order.assigned", label: "Fordel ordrer", guide: "https://manual.simulant.shop/teacher/task/daglig-fordeling" },
    { action: "order.status_changed", label: "Skift status på en ordre", guide: "https://manual.simulant.shop/student/task/tildelt-til-mig" },
    { action: "order.missing_items_set", label: "Markér manglende varer på en ordre", guide: "https://manual.simulant.shop/student/task/tildelt-til-mig" },
    { action: "order.completed", label: "Færdigmeld en ordre", guide: "https://manual.simulant.shop/student/task/tildelt-til-mig" },
    { action: "order.day_transferred", label: "Overfør dagens arbejde til en anden dag", guide: "https://manual.simulant.shop/teacher/task/daglig-fordeling" },
    { action: "ticket.assigned", label: "Fordel sager fra SimDesk", guide: "https://manual.simulant.shop/teacher/task/daglig-fordeling" },
    { action: "ticket.completed", label: "Færdigmeld en sag", guide: "https://manual.simulant.shop/student/task/tildelt-til-mig" },
  ],
};
