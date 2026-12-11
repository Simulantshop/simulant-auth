import type { AppCatalog } from "../activity-logic";

/** Expense: navnene er Expenses audit-handlinger (src/lib/activity-map.ts). */
export const expense: AppCatalog = {
  app: "expense",
  name: "Expense",
  keyActions: [
    { action: "sender.create", label: "Opret en leverandør", guide: "https://manual.simulant.shop/student/expense/leverandorer" },
    { action: "library.install_supplier", label: "Hent en leverandør fra biblioteket", guide: "https://manual.simulant.shop/student/expense/bibliotek" },
    { action: "import.suppliers", label: "Importér leverandører", guide: "https://manual.simulant.shop/student/expense/leverandorer" },
    { action: "template.create", label: "Opret en fakturaskabelon", guide: "https://manual.simulant.shop/student/expense/lobende-regninger" },
    // Lån logges som loan.created siden Expense #22 (før: template.create).
    { action: "loan.created", label: "Opret et lån", guide: "https://manual.simulant.shop/student/expense/laan" },
    { action: "invoice.send", label: "Send en faktura", guide: "https://manual.simulant.shop/student/expense/lobende-regninger" },
    { action: "manual_expense.create", label: "Registrér en udgift manuelt", guide: "https://manual.simulant.shop/student/expense/udgifter" },
    { action: "expense.attachment_upload", label: "Vedhæft et bilag", guide: "https://manual.simulant.shop/student/expense/udgifter" },
    { action: "expense.recipients.assign", label: "Fordel en udgift til en ansvarlig", guide: "https://manual.simulant.shop/student/expense/udgifter" },
    { action: "payment.register", label: "Registrér en betaling", guide: "https://manual.simulant.shop/student/expense/regning" },
    { action: "expense.bulk_mark_paid", label: "Markér udgifter som betalt", guide: "https://manual.simulant.shop/student/expense/udgifter" },
    { action: "budget.upsert", label: "Sæt et budget", guide: "https://manual.simulant.shop/student/expense/rapporter" },
    { action: "payment_preset.create", label: "Opret en betalingsskabelon", guide: "https://manual.simulant.shop/student/expense/standardbetalinger" },
    { action: "loan.extra_payment", label: "Afdrag ekstra på et lån", guide: "https://manual.simulant.shop/student/expense/laan" },
    { action: "loan.refinance", label: "Omlæg et lån", guide: "https://manual.simulant.shop/student/expense/laan" },
  ],
};
