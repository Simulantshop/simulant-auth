import assert from "node:assert/strict";
import test from "node:test";
import {
  INTERNAL_ORG_NAME_PATTERNS,
  KNOWN_COMPANIES,
  ROLE_LABELS_DA,
  ROLE_LABELS_EN,
  companyFacts,
  companyForSchool,
  companyForSlug,
  defineCompany,
  isHiddenOrg,
  isInternalOrgName,
  isVisibleSchool,
  normalizeCvr,
  parseOrgMetadata,
  toOrgMetadata,
} from "./company.ts";
import { ROLES } from "./permissions.ts";

const org = (name: string, metadata?: unknown, slug?: string) => ({ id: "o1", name, metadata, slug });

test("parseOrgMetadata og toOrgMetadata tåler alt", () => {
  assert.deepEqual(parseOrgMetadata(null), {});
  assert.deepEqual(parseOrgMetadata(""), {});
  assert.deepEqual(parseOrgMetadata("{ikke json"), {});
  assert.deepEqual(parseOrgMetadata("[1,2]"), {});
  assert.deepEqual(parseOrgMetadata("42"), {});
  assert.deepEqual(parseOrgMetadata('{"a":1}'), { a: 1 });
  assert.deepEqual(toOrgMetadata('{"a":1}'), { a: 1 });
  assert.deepEqual(toOrgMetadata({ a: 2 }), { a: 2 });
  assert.deepEqual(toOrgMetadata(["x"]), {});
  assert.deepEqual(toOrgMetadata(null), {});
  assert.deepEqual(toOrgMetadata(undefined), {});
  assert.deepEqual(toOrgMetadata(7), {});
});

test("navn: companyName fra metadata vinder", () => {
  const f = companyFacts(org("Aarhus Business College", JSON.stringify({ companyName: "  Nyt Navn ApS " })));
  assert.equal(f.name, "Nyt Navn ApS");
  assert.equal(f.source, "metadata");
  assert.equal(f.schoolName, "Aarhus Business College");
});

test("navn: kataloget på skolens navn (uanset store bogstaver og mellemrum)", () => {
  const f = companyFacts(org("  aarhus   business college ", { sender: { name: "Noget andet" } }));
  assert.equal(f.name, "Triangular");
  assert.equal(f.source, "directory");
  assert.equal(companyFacts(org("Tradium")).name, "DB Design");
  assert.equal(companyFacts(org("TietgenSkolen")).name, "OfficeSupplier");
});

test("navn: kataloget på slug (org.slug, meta.slug, subdomæne, skolens navn)", () => {
  assert.equal(companyFacts(org("Ukendt", {}, "triangular")).name, "Triangular");
  assert.equal(companyFacts(org("Ukendt", { slug: "db-design" })).name, "DB Design");
  // Det gamle navn SupplierShop vises ikke længere; det gamle subdomæne finder stadig virksomheden.
  assert.equal(companyForSlug("suppliershop")?.id, "tec-officesupplier");
  assert.equal(companyForSlug("officesupplier")?.id, "tec-officesupplier");
  assert.equal(companyForSlug("tec-officesupplier")?.name, "OfficeSupplier");
  assert.equal(companyForSlug("tec-officesupplier")?.url, "https://officesupplier.simulant.shop");
  assert.equal(companyForSlug("tec-officesupplier")?.mark, "OS");
  assert.equal(companyForSlug("Aarhus Business College")?.id, "triangular");
  assert.equal(companyForSlug("tietgenskolen")?.id, "tec-officesupplier");
  assert.equal(companyForSlug("ingen"), null);
  assert.equal(companyForSlug(""), null);
  assert.equal(companyForSlug(null), null);
});

test("navn: sender.name, hvis den ikke er skolens navn", () => {
  const f = companyFacts(org("Skolen", { sender: { name: "Elevfirma A/S" } }));
  assert.equal(f.name, "Elevfirma A/S");
  assert.equal(f.source, "metadata");
  const same = companyFacts(org("Skolen", { sender: { name: " skolen " } }));
  assert.equal(same.name, "Skolen");
  assert.equal(same.source, "org");
});

test("navn: org.name som sidste udvej", () => {
  const f = companyFacts(org("Skolen", "ødelagt json"));
  assert.equal(f.name, "Skolen");
  assert.equal(f.source, "org");
  assert.equal(companyFacts({ id: "x", name: "Skolen" }).source, "org");
});

test("stamdata og cvr", () => {
  const f = companyFacts(
    org("Skolen", {
      companyName: "Firma",
      cvr: "1234 5678",
      companyForm: "ApS",
      industryCode: 471100,
      industryName: "Supermarkeder",
      startDate: "2026-08-01",
    }),
  );
  assert.equal(f.cvr, "12345678");
  assert.equal(f.companyForm, "ApS");
  assert.equal(f.industryCode, "471100");
  assert.equal(f.industryName, "Supermarkeder");
  assert.equal(f.startDate, "2026-08-01");
  const empty = companyFacts(org("Skolen", { companyForm: "  ", industryCode: Number.NaN, startDate: true }));
  assert.equal(empty.companyForm, null);
  assert.equal(empty.industryCode, null);
  assert.equal(empty.startDate, null);
  assert.equal(empty.cvr, null);
  for (const bad of ["1234567", "123456789", "DK12345678", "abcdefgh", "", null, undefined, {}]) {
    assert.equal(normalizeCvr(bad), null, String(bad));
  }
  assert.equal(normalizeCvr(12345678), "12345678");
});

test("adresse og kontakt: sender.* med fallback til top-level pr. felt", () => {
  const f = companyFacts(
    org("Skolen", {
      address: "Top 1",
      postcode: "8000",
      city: "Aarhus",
      phone: "11111111",
      email: "top@x.dk",
      sender: { address: "Sender 2", city: " ", email: "s@x.dk" },
    }),
  );
  assert.equal(f.address, "Sender 2");
  assert.equal(f.postcode, "8000");
  assert.equal(f.city, "Aarhus");
  assert.equal(f.phone, "11111111");
  assert.equal(f.email, "s@x.dk");
  const none = companyFacts(org("Skolen", { sender: "ikke et objekt" }));
  assert.deepEqual(
    [none.address, none.postcode, none.city, none.phone, none.email],
    [null, null, null, null, null],
  );
});

test("katalog og companyForSchool", () => {
  assert.equal(KNOWN_COMPANIES.length, 3);
  for (const c of KNOWN_COMPANIES) assert.equal(c.url, `https://${c.hostname}`);
  assert.equal(companyForSchool("Tradium")?.id, "db-design");
  assert.equal(companyForSchool("Ukendt"), null);
  assert.equal(companyForSchool("  "), null);
  assert.equal(companyForSchool(undefined), null);
  assert.equal(defineCompany("x", "X", "S", " X.Simulant.Shop ", "X").url, "https://x.simulant.shop");
  assert.throws(() => defineCompany("x", "X", "S", "evil.example.com", "X"), /Invalid Simulant company hostname/);
});

test("isVisibleSchool: arkiveret, demo og intern skjules", () => {
  assert.equal(isVisibleSchool({}), true);
  assert.equal(isVisibleSchool(null), true);
  assert.equal(isVisibleSchool('{"archived":false,"isDemo":false}'), true);
  assert.equal(isVisibleSchool({ archived: true }), false);
  assert.equal(isVisibleSchool('{"isDemo":true}'), false);
  assert.equal(isVisibleSchool({ internal: true }), false);
  assert.equal(isVisibleSchool({ internal: "true" }), true);
  assert.equal(isVisibleSchool({}, "Simutest"), false);
  assert.equal(isVisibleSchool({}, "Tradium"), true);
});

test("interne navne-mønstre", () => {
  assert.ok(INTERNAL_ORG_NAME_PATTERNS.length >= 4);
  for (const n of ["Simulant Admin", "simulant admin", "Simulant E2E Test School", "Tradium Test", "Simutest", " simutest "]) {
    assert.equal(isInternalOrgName(n), true, n);
  }
  for (const n of ["Tradium", "Testskolen", "Simutest Skole", "Aarhus Business College", "", null, undefined]) {
    assert.equal(isInternalOrgName(n), false, String(n));
  }
});

test("isHiddenOrg", () => {
  assert.equal(isHiddenOrg({ name: "Tradium", metadata: "{}" }), false);
  assert.equal(isHiddenOrg({ name: "Tradium" }), false);
  assert.equal(isHiddenOrg({ name: "Tradium", metadata: '{"archived":true}' }), true);
  assert.equal(isHiddenOrg({ name: "Tradium", metadata: { isDemo: true } }), true);
  assert.equal(isHiddenOrg({ name: "Simulant Admin", metadata: {} }), true);
  assert.equal(isHiddenOrg({ name: "Skole Test", metadata: null }), true);
});

test("rollenavne dækker alle roller", () => {
  for (const r of ROLES) {
    assert.ok(ROLE_LABELS_DA[r]);
    assert.ok(ROLE_LABELS_EN[r]);
  }
  assert.deepEqual(ROLE_LABELS_DA, {
    student: "Elev",
    student_manager: "Elevansvarlig",
    workspace_admin: "Vejleder",
    superadmin: "Superadmin",
  });
  assert.deepEqual(ROLE_LABELS_EN, {
    student: "Student",
    student_manager: "Student supervisor",
    workspace_admin: "Teacher",
    superadmin: "Superadmin",
  });
});
