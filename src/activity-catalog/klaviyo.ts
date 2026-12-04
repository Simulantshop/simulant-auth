import type { AppCatalog } from "../activity-logic";

/** Klaviyo: navnene er Klaviyos audit-handlinger (src/lib/audit.ts → src/lib/activity.ts i simulant-klaviyo). */
export const klaviyo: AppCatalog = {
  app: "klaviyo",
  name: "Klaviyo",
  keyActions: [
    { action: "campaign.create", label: "Opret en kampagne", guide: "https://manual.simulant.shop/student/klaviyo/send-kampagne" },
    { action: "campaign.choose_template", label: "Vælg en skabelon til en kampagne", guide: "https://manual.simulant.shop/student/klaviyo/templates" },
    { action: "campaign.update_content", label: "Redigér indholdet i en kampagnemail", guide: "https://manual.simulant.shop/student/klaviyo/block-editor" },
    { action: "campaign.update_recipients", label: "Vælg modtagere til en kampagne", guide: "https://manual.simulant.shop/student/klaviyo/send-kampagne" },
    { action: "campaign.test_send", label: "Send en testmail", guide: "https://manual.simulant.shop/student/klaviyo/send-kampagne" },
    { action: "campaign.ab_test", label: "Sæt en A/B-test op", guide: "https://manual.simulant.shop/student/klaviyo/send-kampagne" },
    { action: "campaign.schedule", label: "Planlæg en kampagne", guide: "https://manual.simulant.shop/student/klaviyo/send-kampagne" },
    { action: "campaign.send_enqueue", label: "Send en kampagne", guide: "https://manual.simulant.shop/student/klaviyo/send-kampagne" },
    { action: "template.create", label: "Opret en e-mailskabelon", guide: "https://manual.simulant.shop/student/klaviyo/templates" },
    { action: "template.create_from_starter", label: "Opret en skabelon ud fra en færdig starter", guide: "https://manual.simulant.shop/student/klaviyo/templates" },
    { action: "template.update_content", label: "Redigér en e-mailskabelon", guide: "https://manual.simulant.shop/student/klaviyo/block-editor" },
    { action: "saved_section.create", label: "Gem en sektion til genbrug", guide: "https://manual.simulant.shop/student/klaviyo/block-editor" },
    { action: "email_asset.upload", label: "Upload et billede til en mail", guide: "https://manual.simulant.shop/student/klaviyo/block-editor" },
    { action: "flow.create", label: "Opret et automatisk flow", guide: "https://manual.simulant.shop/student/klaviyo/flows" },
    { action: "flow.update_steps", label: "Byg trinene i et flow", guide: "https://manual.simulant.shop/student/klaviyo/flows" },
    { action: "list.create", label: "Opret en liste", guide: "https://manual.simulant.shop/student/klaviyo/lists-segments" },
    { action: "list.export", label: "Eksportér en liste til CSV", guide: "https://manual.simulant.shop/student/klaviyo/lists-segments" },
    { action: "form.create", label: "Opret en tilmeldingsformular", guide: "https://manual.simulant.shop/student/klaviyo/forms" },
  ],
};
