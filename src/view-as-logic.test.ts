import assert from "node:assert/strict";
import test from "node:test";
import {
  NOT_VIEW_AS_SQL,
  VIEW_AS_ROLES,
  effectiveRole,
  hasViewAsHint,
  isViewAsSuperadmin,
  markViewAsMetadata,
  onboardingRowsForView,
  parseViewAsBody,
  parseViewAsSystemKey,
  viewAsSystemKey,
} from "./view-as-logic";

const ALL = ["superadmin", "workspace_admin", "student_manager", "student"] as const;
const RANK = { student: 0, student_manager: 1, workspace_admin: 2, superadmin: 3 } as const;

test("superadmin ser som den valgte rolle", () => {
  for (const r of VIEW_AS_ROLES) assert.equal(effectiveRole({ realRole: "superadmin", viewAsRole: r, isSuperadmin: true }), r);
  assert.equal(effectiveRole({ realRole: "superadmin", viewAsRole: null, isSuperadmin: true }), "superadmin");
});

test("ikke-superadmin påvirkes aldrig af en gemt visning", () => {
  for (const real of [...ALL, null, undefined, "owner"]) {
    for (const v of [...VIEW_AS_ROLES, null, "superadmin", "x"]) {
      assert.equal(effectiveRole({ realRole: real, viewAsRole: v, isSuperadmin: false }), real);
    }
  }
});

test("visningen giver aldrig en højere rolle end ens egen", () => {
  for (const real of ALL) {
    for (const v of VIEW_AS_ROLES) {
      const eff = effectiveRole({ realRole: real, viewAsRole: v, isSuperadmin: true }) as keyof typeof RANK;
      assert.ok(RANK[eff] <= RANK[real], `${real} som ${v} gav ${eff}`);
      assert.equal(eff, RANK[v] < RANK[real] ? v : real);
    }
  }
});

test("ingen rolle i skolen forbliver ingen rolle; ukendte roller røres ikke; superadmin kan ikke vælges", () => {
  assert.equal(effectiveRole({ realRole: null, viewAsRole: "student", isSuperadmin: true }), null);
  assert.equal(effectiveRole({ realRole: undefined, viewAsRole: "student", isSuperadmin: true }), undefined);
  assert.equal(effectiveRole({ realRole: "owner", viewAsRole: "student", isSuperadmin: true }), "owner");
  assert.equal(effectiveRole({ realRole: "student", viewAsRole: "superadmin", isSuperadmin: true }), "student");
});

test("hvem er superadmin", () => {
  assert.equal(isViewAsSuperadmin({ memberRoles: ["student", "superadmin"] }), true);
  assert.equal(isViewAsSuperadmin({ memberRoles: [], userRole: "admin" }), true);
  assert.equal(isViewAsSuperadmin({ memberRoles: ["workspace_admin", "student_manager"], userRole: "user" }), false);
  assert.equal(isViewAsSuperadmin({ memberRoles: [] }), false);
});

test("body til POST /view-as", () => {
  assert.deepEqual(parseViewAsBody({ role: "student" }), { ok: true, role: "student" });
  assert.deepEqual(parseViewAsBody({ role: null }), { ok: true, role: null });
  assert.deepEqual(parseViewAsBody({ role: "superadmin" }), { ok: true, role: null });
  assert.equal(parseViewAsBody({ role: "admin" }).ok, false);
  assert.equal(parseViewAsBody({}).ok, false);
  assert.equal(parseViewAsBody(null).ok, false);
  assert.equal(parseViewAsBody([]).ok, false);
});

test("hint-cookie", () => {
  assert.equal(hasViewAsHint("a=1; __Secure-better-auth.view_as=student"), true);
  assert.equal(hasViewAsHint("better-auth.view_as=student"), true);
  assert.equal(hasViewAsHint("better-auth.session_token=x"), false);
  assert.equal(hasViewAsHint(null), false);
});

test("guide-nøgler pr. visning", () => {
  assert.equal(viewAsSystemKey("nordbank", "student"), "va:student:nordbank");
  assert.deepEqual(parseViewAsSystemKey("va:student:nordbank"), { role: "student", system: "nordbank" });
  assert.equal(parseViewAsSystemKey("nordbank"), null);
  assert.equal(parseViewAsSystemKey("va:superadmin:nordbank"), null);
  const rows = [{ system: "my" }, { system: "va:student:my" }, { system: "va:workspace_admin:console" }];
  assert.deepEqual(onboardingRowsForView(rows, null), [{ system: "my" }]);
  assert.deepEqual(onboardingRowsForView(rows, "student"), [{ system: "my" }].map((r) => r));
  assert.deepEqual(onboardingRowsForView(rows, "workspace_admin"), [{ system: "console" }]);
  assert.deepEqual(onboardingRowsForView(rows, "student_manager"), []);
});

test("aktivitet mærkes og filtreres", () => {
  assert.equal(markViewAsMetadata({ a: 1 }, null)?.a, 1);
  assert.equal(markViewAsMetadata(undefined, null), undefined);
  assert.deepEqual(markViewAsMetadata({ a: 1 }, "student"), { a: 1, viewAsRole: "student" });
  assert.match(NOT_VIEW_AS_SQL, /"viewAsRole":/);
});

test("vejleder/elevansvarlig: kun roller under egen; elever intet", async () => {
  const { viewAsOptionsFor, viewAsAllowed, staffViewAsValid, backToLabel } = await import("./view-as-logic");
  assert.deepEqual(viewAsOptionsFor("superadmin"), ["workspace_admin", "student_manager", "student"]);
  assert.deepEqual(viewAsOptionsFor("workspace_admin"), ["student_manager", "student"]);
  assert.deepEqual(viewAsOptionsFor("student_manager"), ["student"]);
  for (const r of ["student", null, undefined, "owner", ""]) assert.deepEqual(viewAsOptionsFor(r), []);
  assert.equal(viewAsAllowed("workspace_admin", "student"), true);
  assert.equal(viewAsAllowed("workspace_admin", "workspace_admin"), false);
  assert.equal(viewAsAllowed("student_manager", "student_manager"), false);
  assert.equal(viewAsAllowed("student_manager", "workspace_admin"), false);
  assert.equal(viewAsAllowed("student", "student"), false);
  const ok = { viewAsRole: "student", staffRole: "workspace_admin", rowOrganizationId: "a", activeOrganizationId: "a" };
  assert.equal(staffViewAsValid(ok), true);
  assert.equal(staffViewAsValid({ ...ok, activeOrganizationId: "b" }), false, "anden skole");
  assert.equal(staffViewAsValid({ ...ok, activeOrganizationId: null, rowOrganizationId: null }), false, "ingen aktiv skole");
  assert.equal(staffViewAsValid({ ...ok, staffRole: "student" }), false, "ikke længere vejleder");
  assert.equal(staffViewAsValid({ ...ok, staffRole: "student_manager", viewAsRole: "student_manager" }), false);
  assert.equal(backToLabel("workspace_admin"), "Tilbage til vejleder");
  assert.equal(backToLabel("superadmin"), "Tilbage til superadmin");
  assert.equal(backToLabel(undefined), "Tilbage til superadmin");
});

test("kommaseparerede roller (member,workspace_admin)", async () => {
  const { staffRoleOf, hasRole, roleRank, viewAsOptionsFor } = await import("./view-as-logic");
  assert.equal(staffRoleOf("member,workspace_admin"), "workspace_admin");
  assert.equal(staffRoleOf("student_manager, student"), "student_manager");
  assert.equal(staffRoleOf("workspace_admin,student_manager"), "workspace_admin");
  assert.equal(staffRoleOf("student,member"), null);
  assert.equal(staffRoleOf("superadmin"), null);
  assert.equal(hasRole("member,superadmin", "superadmin"), true);
  assert.equal(hasRole("member,superadmins", "superadmin"), false);
  assert.equal(roleRank("member,workspace_admin"), 2);
  assert.equal(roleRank("member,owner"), null);
  assert.deepEqual(viewAsOptionsFor("member,workspace_admin"), ["student_manager", "student"]);
  assert.equal(effectiveRole({ realRole: "member,workspace_admin", viewAsRole: "student", isSuperadmin: true }), "student");
  assert.equal(effectiveRole({ realRole: "member,student", viewAsRole: "student_manager", isSuperadmin: true }), "member,student");
});
