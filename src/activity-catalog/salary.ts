import type { AppCatalog } from "../activity-logic";

/** Salary: navnene logges via src/lib/activity.ts og activity-map.ts i simulant-salary (lønaudit spejles, øvrige handlinger direkte). */
export const salary: AppCatalog = {
  app: "salary",
  name: "Salary",
  keyActions: [
    { action: "employee.created", label: "Opret en medarbejder", guide: "https://manual.simulant.shop/student/salary/medarbejdere" },
    { action: "employee.updated", label: "Redigér en medarbejders stamdata eller løn", guide: "https://manual.simulant.shop/student/salary/medarbejdere" },
    { action: "tax_card.requested", label: "Hent eller indtast et nyt skattekort", guide: "https://manual.simulant.shop/student/salary/skattekort" },
    { action: "contract.sent", label: "Send en ansættelseskontrakt til underskrift", guide: "https://manual.simulant.shop/student/salary/kontrakt" },
    { action: "time.registered", label: "Registrér timer for en medarbejder", guide: "https://manual.simulant.shop/student/salary/tidsregistrering" },
    { action: "time.approved", label: "Godkend en tidsregistrering", guide: "https://manual.simulant.shop/student/salary/tidsregistrering" },
    { action: "one_time_pay.added", label: "Tilføj et engangstillæg eller -fradrag", guide: "https://manual.simulant.shop/student/salary/loentilllaeg" },
    { action: "payslip.note_added", label: "Skriv en tekst på lønsedlen", guide: "https://manual.simulant.shop/student/salary/loentilllaeg" },
    { action: "leave.registered", label: "Registrér ferie, sygdom eller barsel", guide: "https://manual.simulant.shop/student/salary/fravaer" },
    { action: "payroll.created", label: "Opret en lønperiode", guide: "https://manual.simulant.shop/student/salary/loenkoersel" },
    { action: "payroll.approved", label: "Godkend og udbetal en lønkørsel", guide: "https://manual.simulant.shop/student/salary/loenkoersel" },
    { action: "payslip.downloaded", label: "Hent en lønseddel som PDF", guide: "https://manual.simulant.shop/student/salary/loensedler" },
    { action: "bookkeeping.exported", label: "Eksportér lønnens bogføring til e-conomic", guide: "https://manual.simulant.shop/student/salary/bogfoering" },
    { action: "employee.terminated", label: "Fratræd en medarbejder", guide: "https://manual.simulant.shop/student/salary/medarbejdere" },
    { action: "company.profile_saved", label: "Udfyld virksomhedens stamdata" },
  ],
};
