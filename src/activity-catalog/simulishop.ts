import type { AppCatalog } from "../activity-logic";

/**
 * Simulishop: navnene logges af aktivitetslaget i simulishop (src/lib/activity/map.ts – ét fælles lag,
 * der logger alle admin-handlinger, som ændrer data). Rækkefølge = webshoppens arbejdsgang.
 */
export const simulishop: AppCatalog = {
  app: "simulishop",
  name: "Simulishop",
  keyActions: [
    { action: "product.created", label: "Opret et produkt", guide: "https://manual.simulant.shop/student/simulishop/produkter/opret-produkt" },
    { action: "product.updated", label: "Redigér et produkt (pris, tekst eller varianter)", guide: "https://manual.simulant.shop/student/simulishop/produkter/opret-produkt" },
    { action: "product.image_uploaded", label: "Upload et produktbillede", guide: "https://manual.simulant.shop/student/simulishop/produkter/opret-produkt" },
    { action: "collection.created", label: "Opret en kategori", guide: "https://manual.simulant.shop/student/simulishop/produkter/kategorier" },
    { action: "inventory.adjusted", label: "Regulér lagerbeholdningen", guide: "https://manual.simulant.shop/student/simulishop/produkter/reguler-lager" },
    { action: "purchase_order.received", label: "Modtag varer fra en indkøbsordre", guide: "https://manual.simulant.shop/student/simulishop/produkter/indkoeb-og-overfoersler" },
    { action: "order.marked_paid", label: "Registrér betalingen på en ordre", guide: "https://manual.simulant.shop/student/simulishop/ordrer/behandl-ordre" },
    { action: "order.fulfilled", label: "Send en ordre (opret forsendelse)", guide: "https://manual.simulant.shop/student/simulishop/ordrer/forsendelse" },
    { action: "order.status_changed", label: "Skift status på en ordre", guide: "https://manual.simulant.shop/student/simulishop/ordrer/ordrestatusser" },
    { action: "order.edited", label: "Redigér en ordre", guide: "https://manual.simulant.shop/student/simulishop/ordrer/rediger-ordre" },
    { action: "order.cancelled", label: "Annullér en ordre", guide: "https://manual.simulant.shop/student/simulishop/ordrer/behandl-ordre" },
    { action: "order.refunded", label: "Refundér en ordre med kreditnota", guide: "https://manual.simulant.shop/student/simulishop/ordrer/refusion" },
    { action: "order.customer_mailed", label: "Skriv til kunden om en ordre", guide: "https://manual.simulant.shop/student/simulishop/ordrer/kontakt-kunden" },
    { action: "draft_order.completed", label: "Opret en ordre manuelt fra en kladde", guide: "https://manual.simulant.shop/student/simulishop/ordrer/kladder" },
    { action: "invoice.generated", label: "Lav en faktura", guide: "https://manual.simulant.shop/student/simulishop/ordrer/fakturaer" },
    { action: "return.approved", label: "Godkend en returnering", guide: "https://manual.simulant.shop/student/simulishop/ordrer/returer" },
    { action: "return.received", label: "Modtag en returvare", guide: "https://manual.simulant.shop/student/simulishop/ordrer/returer" },
    { action: "customer.created", label: "Opret en kunde", guide: "https://manual.simulant.shop/student/simulishop/kunder" },
    { action: "customer.note_added", label: "Skriv en note på en kunde", guide: "https://manual.simulant.shop/student/simulishop/kunder/kundeside" },
    { action: "discount.created", label: "Opret en rabat eller kampagne", guide: "https://manual.simulant.shop/student/simulishop/rabatter" },
    { action: "gift_card.issued", label: "Udsted et gavekort", guide: "https://manual.simulant.shop/student/simulishop/produkter/gavekort" },
    { action: "theme.edited", label: "Redigér butikkens design", guide: "https://manual.simulant.shop/student/simulishop/online-butik/temaeditor" },
    { action: "theme.published", label: "Udgiv butikkens design", guide: "https://manual.simulant.shop/student/simulishop/online-butik/temaer" },
    { action: "page.created", label: "Opret en side i butikken", guide: "https://manual.simulant.shop/student/simulishop/online-butik/side-designer" },
    { action: "blog_post.created", label: "Skriv et blogindlæg", guide: "https://manual.simulant.shop/student/simulishop/online-butik/blog" },
    { action: "menu.saved", label: "Redigér butikkens menu", guide: "https://manual.simulant.shop/student/simulishop/online-butik/navigation" },
    { action: "mail_template.saved", label: "Tilpas en mailskabelon", guide: "https://manual.simulant.shop/student/simulishop/mailcenter/skabeloner" },
    { action: "mail_flow.saved", label: "Byg et automatisk mailflow", guide: "https://manual.simulant.shop/student/simulishop/mailcenter/flows" },
  ],
};
