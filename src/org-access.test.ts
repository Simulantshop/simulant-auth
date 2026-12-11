import assert from "node:assert/strict";
import test from "node:test";
import { canSwitchToOrg, switcherOrgs } from "./org-access";

const orgs = [
  { id: "admin", name: "Simulant Admin", metadata: null },
  { id: "b", name: "Tradium", metadata: JSON.stringify({ entitlements: ["task", "my"] }) },
  { id: "a", name: "Akademiet", metadata: { entitlements: ["my"] } },
  { id: "old", name: "Lukket skole", metadata: JSON.stringify({ archived: true, entitlements: ["task"] }) },
  { id: "c", name: "Ørestad", metadata: "ikke json" },
];
const base = { adminTeamId: "admin" };

test("superadmin ser alle skoler (ikke arkiverede eller admin-teamet), sorteret", () => {
  const ids = switcherOrgs(orgs, { ...base, superadmin: true, memberOrgIds: ["admin"] }).map((o) => o.id);
  assert.deepEqual(ids, ["a", "b", "c"]);
});

test("andre ser kun skoler, de er medlem af", () => {
  const ids = switcherOrgs(orgs, { ...base, superadmin: false, memberOrgIds: ["b", "old"] }).map((o) => o.id);
  assert.deepEqual(ids, ["b"]);
  assert.deepEqual(switcherOrgs(orgs, { ...base, superadmin: false, memberOrgIds: [] }), []);
});

test("appSlug: kun skoler med appen slået til i Console – også for superadmin", () => {
  assert.deepEqual(switcherOrgs(orgs, { ...base, superadmin: true, memberOrgIds: [], appSlug: "task" }).map((o) => o.id), ["b"]);
  assert.deepEqual(switcherOrgs(orgs, { ...base, superadmin: false, memberOrgIds: ["a"], appSlug: "task" }), []);
});

test("dubletter (fx samme skole fra flere kilder) vises én gang", () => {
  assert.equal(switcherOrgs([orgs[1], orgs[1]], { ...base, superadmin: true, memberOrgIds: [] }).length, 1);
});

test("canSwitchToOrg følger samme regel", () => {
  assert.equal(canSwitchToOrg(orgs[2], { ...base, superadmin: true, memberOrgIds: [] }), true);
  assert.equal(canSwitchToOrg(orgs[2], { ...base, superadmin: false, memberOrgIds: [] }), false);
  assert.equal(canSwitchToOrg(orgs[3], { ...base, superadmin: true, memberOrgIds: [] }), false);
  assert.equal(canSwitchToOrg(orgs[0], { ...base, superadmin: true, memberOrgIds: ["admin"] }), false);
});
