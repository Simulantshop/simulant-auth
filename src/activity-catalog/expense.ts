import type { AppCatalog } from "../activity-logic";

/** Expense: navnene er Expenses audit-handlinger (src/lib/activity-map.ts). */
export const expense: AppCatalog = {
  app: "expense",
  name: "Expense",
  keyActions: [
    { action: "sender.create", label: "Opret en leverandør" },
    { action: "library.install_supplier", label: "Hent en leverandør fra biblioteket" },
    { action: "import.suppliers", label: "Importér leverandører" },
    { action: "template.create", label: "Opret en fakturaskabelon" },
    { action: "invoice.send", label: "Send en faktura" },
    { action: "manual_expense.create", label: "Registrér en udgift manuelt" },
    { action: "expense.attachment_upload", label: "Vedhæft et bilag" },
    { action: "expense.recipients.assign", label: "Fordel en udgift til en ansvarlig" },
    { action: "payment.register", label: "Registrér en betaling" },
    { action: "expense.bulk_mark_paid", label: "Markér udgifter som betalt" },
    { action: "budget.upsert", label: "Sæt et budget" },
    { action: "payment_preset.create", label: "Opret en betalingsskabelon" },
    { action: "loan.extra_payment", label: "Afdrag ekstra på et lån" },
    { action: "loan.refinance", label: "Omlæg et lån" },
  ],
};
