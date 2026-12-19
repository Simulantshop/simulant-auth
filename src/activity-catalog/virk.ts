import type { AppCatalog } from "../activity-logic";

/** Virk: navnene er Virks revisionshandlinger (src/lib/audit.ts → src/lib/activity.ts i simulant-virk). */
export const virk: AppCatalog = {
  app: "virk",
  name: "Virk",
  keyActions: [
    { action: "folder.created", label: "Opret en mappe i Digital Post", guide: "https://manual.simulant.shop/student/virk/mapper" },
    { action: "folder.updated", label: "Omdøb en mappe", guide: "https://manual.simulant.shop/student/virk/mapper" },
    { action: "message.moved", label: "Flyt et brev til en mappe", guide: "https://manual.simulant.shop/student/virk/mapper" },
    { action: "message.flagged", label: "Markér et brev med flag", guide: "https://manual.simulant.shop/student/virk/mapper" },
    { action: "message.marked_unread", label: "Markér et brev som ulæst", guide: "https://manual.simulant.shop/student/virk/beskeder" },
    { action: "message.deleted", label: "Slet et brev", guide: "https://manual.simulant.shop/student/virk/beskeder" },
    { action: "message.restored", label: "Gendan et slettet brev", guide: "https://manual.simulant.shop/student/virk/beskeder" },
    { action: "folder.deleted", label: "Slet en mappe", guide: "https://manual.simulant.shop/student/virk/mapper" },
    { action: "company_people.updated", label: "Registrér en ændring i ejere og ledelse", guide: "https://manual.simulant.shop/student/virk" },
    { action: "annual_report.draft_created", label: "Start en indberetning af årsrapporten", guide: "https://manual.simulant.shop/student/virk" },
    { action: "annual_report.pdf_attached", label: "Vedhæft årsrapporten som PDF", guide: "https://manual.simulant.shop/student/virk" },
    { action: "annual_report.submitted", label: "Indsend årsrapporten", guide: "https://manual.simulant.shop/student/virk" },
  ],
};
