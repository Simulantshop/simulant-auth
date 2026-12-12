import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ViewAsBanner, ViewAsSwitcher, viewAsBannerText } from "./view-as";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

test("vælgeren vises kun for superadmins", () => {
  assert.equal(html(<ViewAsSwitcher canViewAs={false} viewAsRole={null} />), "");
  assert.equal(html(<ViewAsSwitcher canViewAs={false} viewAsRole="student" compact />), "");
  assert.equal(html(<ViewAsSwitcher />), "", "uden props: intet før login-værten har svaret");
  const own = html(<ViewAsSwitcher canViewAs viewAsRole={null} compact />);
  assert.match(own, /Vis som/);
  assert.doesNotMatch(own, /<select/, "ingen native select (ejerkrav)");
  assert.match(own, /Lærer/);
  assert.match(own, /Elevansvarlig/);
});

test("compact viser kun vælgeren, også under en visning", () => {
  const out = html(<ViewAsSwitcher canViewAs viewAsRole="student" compact />);
  assert.match(out, /data-view-as="student"/);
  assert.doesNotMatch(out, /Du ser Simulant som/);
});

test("banneret står kun der, mens en superadmin ser som en anden rolle", () => {
  assert.equal(html(<ViewAsBanner canViewAs viewAsRole={null} />), "");
  assert.equal(html(<ViewAsBanner canViewAs={false} viewAsRole="student" />), "");
  const out = html(<ViewAsBanner canViewAs viewAsRole="student" />);
  assert.match(out, /Du ser Simulant som <strong>Elev<\/strong>/);
  assert.match(out, /Tilbage til superadmin/);
  assert.equal(viewAsBannerText("workspace_admin"), "Du ser Simulant som Lærer");
});
