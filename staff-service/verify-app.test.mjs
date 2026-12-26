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
test("staff deployment gates access and blocks public checkout", async () => {
  const { handleRequest: cafe } = await import("./index.mjs");
  process.env.STAFF_ONLY = "true";
  try {
    const res = { set() {}, sendStatus: (s) => s, json: (v) => v };
    const get = (path) => cafe({ path, method: "GET" }, res);
    await get("/health");
    let result;
    res.sendStatus = (s) => {
      result = s;
    };
    res.json = (v) => {
      result = v;
    };
    await get("/health");
    assert.deepEqual(result, { staff: true });
    await get("/orders");
    assert.equal(result, 404);
    delete process.env.STAFF_ONLY;
    await get("/orders");
    assert.equal(result, 404);
    await get("/events");
    assert.equal(result, 404);
    await cafe(
      {
        method: "POST",
        path: "/staff",
        is: () => true,
        body: { action: "board" },
        rawBody: Buffer.from("{}"),
        get: () => undefined,
      },
      res,
    );
    assert.equal(result, 403);
  } finally {
    delete process.env.STAFF_ONLY;
  }
});
