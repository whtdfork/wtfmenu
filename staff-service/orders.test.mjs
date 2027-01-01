import test from "node:test";
import assert from "node:assert/strict";
import { place, act, reconcile } from "./orders.mjs";
import { catalog } from "../order/catalog.mjs";
import { readFileSync } from "node:fs";
const products = new Map(
  catalog(
    readFileSync(new URL("../order/menu.csv", import.meta.url), "utf8"),
  ).map((p) => [p.id, p]),
);
products.get("MENU-001").recipe = { momos: 6 };
const now = new Date("2026-01-01T18:31Z");
const cashier = { role: "cashier", uid: "counter" },
  cook = { role: "cook", uid: "kitchen" };
function fixture() {
  const db = new Map();
  const tx = {
    get: (k) => structuredClone(db.get(k)),
    set: (k, v) => db.set(k, structuredClone(v)),
    create: (k, v) => {
      assert(!db.has(k), "duplicate");
      db.set(k, structuredClone(v));
    },
    delete: (k) => db.delete(k),
  };
  const id = crypto.randomUUID();
  const input = {
    requestId: id,
    customer: "Test",
    phone: "9000000000",
    mode: "Pickup",
    lines: [{ id: "MENU-001", quantity: 2 }],
    total: 178,
  };
  return {
    db,
    tx,
    id,
    input,
    submit: (v = {}) => place(tx, { ...input, ...v }, products, now),
    go: (a, s = cashier, p) => act(tx, id, s, a, now, p),
  };
}
test("IST numbering, retries and different requests", async () => {
  const { submit } = fixture();
  assert.equal((await submit()).orderId, "WDF-20260102-001");
  assert.equal((await submit()).orderId, "WDF-20260102-001");
  await assert.rejects(submit({ customer: "Other" }));
  assert.equal(
    (await submit({ requestId: crypto.randomUUID() })).orderId,
    "WDF-20260102-002",
  );
});
test("invalid orders", async () => {
  const { submit, db } = fixture();
  for (const v of [
    { total: 1 },
    { lines: [] },
    { lines: [{ id: "MENU-001", quantity: -1 }] },
    { phone: "fake" },
  ])
    await assert.rejects(submit(v));
  assert.equal(db.size, 0);
});
test("kitchen isolation, preparation usage and cashier confirmation", async () => {
  const { submit, go, db, id } = fixture();
  await submit();
  await assert.rejects(go("accept", cashier));
  await go("accept", cook);
  assert(!JSON.stringify(db.get("kitchen/" + id)).includes("9000000000"));
  await go("prepare", cook);
  await assert.rejects(go("prepare", cook));
  assert.equal(db.get("stockUsage/" + id + "/ingredients/momos").units, 12);
  await go("ready", cook);
  await assert.rejects(go("complete"));
  const payment = { method: "upi", ref: "TEST123", paise: 17800 };
  await assert.rejects(go("verify", cook, payment));
  await assert.rejects(go("verify", cashier, { ...payment, paise: 1 }));
  await go("verify", cashier, payment);
  await assert.rejects(go("verify", cashier, payment));
  await go("complete");
  assert(!db.has("kitchen/" + id));
});
test("physical count is two pieces short", () => {
  assert.deepEqual(
    reconcile({ opening: 100, received: 20, used: 12, waste: 1, closing: 105 }),
    { expected: 107, variance: -2 },
  );
});
