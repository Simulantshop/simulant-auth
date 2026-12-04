import type { AppCatalog } from "../activity-logic";

/**
 * Simulishop: navnene logges af aktivitetslaget i simulishop (src/lib/activity/map.ts – ét fælles lag,
 * der logger alle admin-handlinger, som ændrer data). Rækkefølge = webshoppens arbejdsgang.
 */
export const simulishop: AppCatalog = {
  app: "simulishop",
  name: "Simulishop",
  keyActions: [
    { action: "product.created", label: "Opret et produkt" },
    { action: "product.updated", label: "Redigér et produkt (pris, tekst eller varianter)" },
    { action: "product.image_uploaded", label: "Upload et produktbillede" },
    { action: "collection.created", label: "Opret en kategori" },
    { action: "inventory.adjusted", label: "Regulér lagerbeholdningen" },
    { action: "purchase_order.received", label: "Modtag varer fra en indkøbsordre" },
    { action: "order.marked_paid", label: "Registrér betalingen på en ordre" },
    { action: "order.fulfilled", label: "Send en ordre (opret forsendelse)" },
    { action: "order.status_changed", label: "Skift status på en ordre" },
    { action: "order.edited", label: "Redigér en ordre" },
    { action: "order.cancelled", label: "Annullér en ordre" },
    { action: "order.refunded", label: "Refundér en ordre med kreditnota" },
    { action: "order.customer_mailed", label: "Skriv til kunden om en ordre" },
    { action: "draft_order.completed", label: "Opret en ordre manuelt fra en kladde" },
    { action: "invoice.generated", label: "Lav en faktura" },
    { action: "return.approved", label: "Godkend en returnering" },
    { action: "return.received", label: "Modtag en returvare" },
    { action: "customer.created", label: "Opret en kunde" },
    { action: "customer.note_added", label: "Skriv en note på en kunde" },
    { action: "discount.created", label: "Opret en rabat eller kampagne" },
    { action: "gift_card.issued", label: "Udsted et gavekort" },
    { action: "theme.edited", label: "Redigér butikkens design" },
    { action: "theme.published", label: "Udgiv butikkens design" },
    { action: "page.created", label: "Opret en side i butikken" },
    { action: "blog_post.created", label: "Skriv et blogindlæg" },
    { action: "menu.saved", label: "Redigér butikkens menu" },
    { action: "mail_template.saved", label: "Tilpas en mailskabelon" },
    { action: "mail_flow.saved", label: "Byg et automatisk mailflow" },
  ],
};
