import { test } from "node:test";
import assert from "node:assert/strict";
import { verifiedApp } from "./verify-app.mjs";
const check = {
  async verifyToken(token) {
    if (token === "expired") throw Error("expired");
    return { appId: token };
  },
};
test("App Check requires the intended verified app", async () => {
  for (const token of [null, undefined, "", " ", "expired", "other"])
    assert.equal(await verifiedApp(check, "website", token), false);
  assert.equal(await verifiedApp(check, undefined, "website"), false);
  assert.equal(await verifiedApp(check, "website", "website"), true);
});
