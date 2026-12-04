import type { AppCatalog } from "../activity-logic";

/** Teachbase: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-teachbase. */
export const teachbase: AppCatalog = {
  app: "teachbase",
  name: "Teachbase",
  keyActions: [
    { action: "quiz.answered", label: "Besvar en quiz fra læreren" },
    { action: "practice.submitted", label: "Aflever en praktisk opgave" },
    { action: "reflection.submitted", label: "Aflever en refleksion" },
    { action: "lesson.task_answered", label: "Besvar en opgave i et lektionsforløb" },
    { action: "exercise.completed", label: "Gennemfør en øvelse (svindel, billeddata, adgangskode)" },
    { action: "share.created", label: "Del en opgave med eleverne" },
    { action: "share.closed", label: "Luk for svar på en opgave" },
    { action: "share.reopened", label: "Genåbn en opgave for svar" },
    { action: "share.responses_deleted", label: "Slet besvarelser" },
  ],
};
