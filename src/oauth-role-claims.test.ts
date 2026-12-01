import assert from "node:assert/strict";
import test from "node:test";
import { effectiveShopRole, resolveSimulantRoleClaim } from "./oauth-role-claims.ts";

test("OAuth role claim is scoped to the client organization", async () => {
  const calls: Array<[string, string]> = [];
  const result = await resolveSimulantRoleClaim(
    "user-1",
    { organizationId: "org-client" },
    async (userId, organizationId) => {
      calls.push([userId, organizationId]);
      return "student_manager";
    },
  );

  assert.deepEqual(calls, [["user-1", "org-client"]]);
  assert.deepEqual(result, { simulant_role: "student_manager" });
});

test("OAuth role claim fails closed without valid tenant context", async () => {
  let lookups = 0;
  const lookup = async () => {
    lookups += 1;
    return "superadmin";
  };

  assert.deepEqual(await resolveSimulantRoleClaim("user-1", null, lookup), {});
  assert.deepEqual(
    await resolveSimulantRoleClaim("user-1", { organizationId: 42 }, lookup),
    {},
  );
  assert.deepEqual(
    await resolveSimulantRoleClaim(null, { organizationId: "org-client" }, lookup),
    {},
  );
  assert.equal(lookups, 0);
});

test("OAuth role claim omits absent memberships and lookup failures", async () => {
  assert.deepEqual(
    await resolveSimulantRoleClaim(
      "user-1",
      { organizationId: "org-client" },
      async () => null,
    ),
    {},
  );
  assert.deepEqual(
    await resolveSimulantRoleClaim(
      "user-1",
      { organizationId: "org-client" },
      async () => {
        throw new Error("database unavailable");
      },
    ),
    {},
  );
});

test("platform superadmin is superadmin where they are a school admin", async () => {
  const asTeacher = async () => "workspace_admin";
  assert.deepEqual(
    await resolveSimulantRoleClaim("admin-1", { organizationId: "org-client" }, asTeacher, async () => true),
    { simulant_role: "superadmin" },
  );
  // An ordinary teacher stays a teacher.
  assert.deepEqual(
    await resolveSimulantRoleClaim("teacher-1", { organizationId: "org-client" }, asTeacher, async () => false),
    { simulant_role: "workspace_admin" },
  );
  // Not a member of the school: no claim, also for a platform superadmin.
  assert.deepEqual(
    await resolveSimulantRoleClaim("admin-1", { organizationId: "org-client" }, async () => null, async () => true),
    {},
  );
  // A failing platform lookup never adds privilege.
  assert.deepEqual(
    await resolveSimulantRoleClaim("admin-1", { organizationId: "org-client" }, asTeacher, async () => {
      throw new Error("database unavailable");
    }),
    { simulant_role: "workspace_admin" },
  );
});

test("effectiveShopRole", () => {
  assert.equal(effectiveShopRole("workspace_admin", true), "superadmin");
  assert.equal(effectiveShopRole("superadmin", true), "superadmin");
  // A deliberately lower membership is kept (e.g. testing the student view).
  assert.equal(effectiveShopRole("student", true), "student");
  assert.equal(effectiveShopRole("student_manager", true), "student_manager");
  assert.equal(effectiveShopRole("workspace_admin", false), "workspace_admin");
  assert.equal(effectiveShopRole(null, true), null);
  assert.equal(effectiveShopRole(undefined, false), null);
});
