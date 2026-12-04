import type { AppCatalog } from "../activity-logic";

/** Klaviyo: navnene er Klaviyos audit-handlinger (src/lib/audit.ts → src/lib/activity.ts i simulant-klaviyo). */
export const klaviyo: AppCatalog = {
  app: "klaviyo",
  name: "Klaviyo",
  keyActions: [
    { action: "campaign.create", label: "Opret en kampagne" },
    { action: "campaign.choose_template", label: "Vælg en skabelon til en kampagne" },
    { action: "campaign.update_content", label: "Redigér indholdet i en kampagnemail" },
    { action: "campaign.update_recipients", label: "Vælg modtagere til en kampagne" },
    { action: "campaign.test_send", label: "Send en testmail" },
    { action: "campaign.ab_test", label: "Sæt en A/B-test op" },
    { action: "campaign.schedule", label: "Planlæg en kampagne" },
    { action: "campaign.send_enqueue", label: "Send en kampagne" },
    { action: "template.create", label: "Opret en e-mailskabelon" },
    { action: "template.create_from_starter", label: "Opret en skabelon ud fra en færdig starter" },
    { action: "template.update_content", label: "Redigér en e-mailskabelon" },
    { action: "saved_section.create", label: "Gem en sektion til genbrug" },
    { action: "email_asset.upload", label: "Upload et billede til en mail" },
    { action: "flow.create", label: "Opret et automatisk flow" },
    { action: "flow.update_steps", label: "Byg trinene i et flow" },
    { action: "list.create", label: "Opret en liste" },
    { action: "list.export", label: "Eksportér en liste til CSV" },
    { action: "form.create", label: "Opret en tilmeldingsformular" },
  ],
};
