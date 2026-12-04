import type { AppCatalog } from "../activity-logic";

/** Virk: navnene er Virks revisionshandlinger (src/lib/audit.ts → src/lib/activity.ts i simulant-virk). */
export const virk: AppCatalog = {
  app: "virk",
  name: "Virk",
  keyActions: [
    { action: "folder.created", label: "Opret en mappe i Digital Post" },
    { action: "folder.updated", label: "Omdøb en mappe" },
    { action: "message.moved", label: "Flyt et brev til en mappe" },
    { action: "message.flagged", label: "Markér et brev med flag" },
    { action: "message.marked_unread", label: "Markér et brev som ulæst" },
    { action: "message.deleted", label: "Slet et brev" },
    { action: "message.restored", label: "Gendan et slettet brev" },
    { action: "folder.deleted", label: "Slet en mappe" },
  ],
};
