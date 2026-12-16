import type { AppCatalog } from "../activity-logic";

/** Teachbase: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-teachbase. */
export const teachbase: AppCatalog = {
  app: "teachbase",
  name: "Teachbase",
  keyActions: [
    { action: "quiz.answered", label: "Besvar en quiz fra vejlederen", guide: "https://manual.simulant.shop/student/teachbase" },
    { action: "practice.submitted", label: "Aflever en praktisk opgave", guide: "https://manual.simulant.shop/student/teachbase" },
    { action: "reflection.submitted", label: "Aflever en refleksion", guide: "https://manual.simulant.shop/student/teachbase" },
    { action: "lesson.task_answered", label: "Besvar en opgave i et lektionsforløb", guide: "https://manual.simulant.shop/student/teachbase" },
    { action: "exercise.completed", label: "Gennemfør en øvelse (svindel, billeddata, adgangskode)", guide: "https://manual.simulant.shop/student/teachbase" },
    { action: "share.created", label: "Del en opgave med eleverne", guide: "https://manual.simulant.shop/teacher/teachbase/del-opgaver" },
    { action: "share.closed", label: "Luk for svar på en opgave", guide: "https://manual.simulant.shop/teacher/teachbase/besvarelser" },
    { action: "share.reopened", label: "Genåbn en opgave for svar", guide: "https://manual.simulant.shop/teacher/teachbase/besvarelser" },
    { action: "share.responses_deleted", label: "Slet besvarelser", guide: "https://manual.simulant.shop/teacher/teachbase/besvarelser" },
  ],
};
