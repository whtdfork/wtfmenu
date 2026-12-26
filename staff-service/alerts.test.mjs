import { test } from "node:test";
import assert from "node:assert/strict";
import { recipients } from "./alerts.mjs";
test("background alerts follow role, suspension and shift expiry", () => {
  const cook = {
    active: true,
    status: "active",
    role: "cook",
    alert: { token: "one", since: 100 },
  };
  const staff = [
    cook,
    cook,
    { ...cook, active: false, alert: { token: "blocked", since: 100 } },
    { ...cook, role: "cashier", alert: { token: "two", since: 100 } },
  ];
  assert.deepEqual(recipients(staff, "pending", 200000), ["one"]);
  assert.deepEqual(recipients(staff, "ready", 200000), ["two"]);
  assert.deepEqual(recipients(staff, "pending", 43300000), []);
  assert.deepEqual(
    recipients([{ ...cook, invalidBefore: 100 }], "pending", 200000),
    [],
  );
});
