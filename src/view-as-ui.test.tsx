import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ViewAsBanner, ViewAsSwitcher, viewAsBannerText } from "./view-as";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

test("vælgeren vises kun for brugere, der kan vælge", () => {
  assert.equal(html(<ViewAsSwitcher canViewAs={false} viewAsRole={null} />), "");
  assert.equal(html(<ViewAsSwitcher canViewAs={false} viewAsRole="student" compact />), "");
  assert.equal(html(<ViewAsSwitcher />), "", "uden props: intet før login-værten har svaret");
  const own = html(<ViewAsSwitcher canViewAs viewAsRole={null} compact />);
  assert.match(own, /Vis som/);
  assert.doesNotMatch(own, /<select/, "ingen native select (ejerkrav)");
  assert.match(own, /Vejleder/);
  assert.match(own, /Elevansvarlig/);
  assert.doesNotMatch(own, /Lærer/);
});

test("vejleder ser kun egen rolle og rollerne under; elevansvarlig kun Elev; elev intet", () => {
  const v = html(<ViewAsSwitcher canViewAs viewAsRole={null} selfRole="workspace_admin" compact />);
  assert.match(v, />Vejleder</);
  assert.match(v, />Elevansvarlig</);
  assert.match(v, />Elev</);
  assert.doesNotMatch(v, /Superadmin/);
  const ea = html(<ViewAsSwitcher canViewAs viewAsRole={null} selfRole="student_manager" compact />);
  assert.doesNotMatch(ea, /Vejleder|Superadmin/);
  assert.match(ea, />Elevansvarlig</);
  assert.match(ea, />Elev</);
  assert.equal(html(<ViewAsSwitcher canViewAs viewAsRole={null} selfRole="student" compact />), "");
  const b = html(<ViewAsBanner canViewAs viewAsRole="student" selfRole="workspace_admin" />);
  assert.match(b, /Du ser Simulant som <strong>Elev<\/strong>/);
  assert.match(b, /Tilbage til vejleder/);
  assert.doesNotMatch(b, /superadmin|Superadmin/);
  const b2 = html(<ViewAsBanner canViewAs viewAsRole="student" selfRole="student_manager" />);
  assert.match(b2, /Tilbage til elevansvarlig/);
  assert.doesNotMatch(b2, /Skift til/, "ingen andre roller at skifte til");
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
  assert.equal(viewAsBannerText("workspace_admin"), "Du ser Simulant som Vejleder");
});
