import type { AppCatalog } from "../activity-logic";

/** Salary: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-salary (lønaudit spejles, øvrige handlinger direkte). */
export const salary: AppCatalog = {
  app: "salary",
  name: "Salary",
  keyActions: [
    { action: "employee.created", label: "Opret en medarbejder" },
    { action: "employee.updated", label: "Redigér en medarbejders stamdata eller løn" },
    { action: "tax_card.requested", label: "Hent eller indtast et nyt skattekort" },
    { action: "contract.sent", label: "Send en ansættelseskontrakt til underskrift" },
    { action: "time.registered", label: "Registrér timer for en medarbejder" },
    { action: "time.approved", label: "Godkend en tidsregistrering" },
    { action: "one_time_pay.added", label: "Tilføj et engangstillæg eller -fradrag" },
    { action: "payslip.note_added", label: "Skriv en tekst på lønsedlen" },
    { action: "leave.registered", label: "Registrér ferie, sygdom eller barsel" },
    { action: "payroll.created", label: "Opret en lønperiode" },
    { action: "payroll.approved", label: "Godkend og udbetal en lønkørsel" },
    { action: "payslip.downloaded", label: "Hent en lønseddel som PDF" },
    { action: "bookkeeping.exported", label: "Eksportér lønnens bogføring til e-conomic" },
    { action: "employee.terminated", label: "Fratræd en medarbejder" },
    { action: "company.profile_saved", label: "Udfyld virksomhedens stamdata" },
  ],
};
