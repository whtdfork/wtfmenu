import { test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { submit, staffOperation, limit } from "./service.mjs";
import { businessDate } from "./orders.mjs";
import { catalog } from "./catalog.mjs";
import { readFileSync } from "node:fs";
const host = process.env.FIRESTORE_EMULATOR_HOST;
test(
  "emulator transactions and staff permissions",
  { skip: !host },
  async () => {
    assert.match(host, /^127\.0\.0\.1:\d+$/);
    const projectId = "demo-cafe";
    const db = getFirestore(initializeApp({ projectId }), "cafe-orders");
    const now = new Date(),
      day = businessDate(now);
    const items = catalog(readFileSync("../order/menu.csv", "utf8"));
    const call = (role, action, attrs = {}) =>
      staffOperation(db, { role, uid: "user" }, { action, ...attrs }, now);
    const id = crypto.randomUUID(),
      sku = "dumplings";
    const input = {
      requestId: id,
      customer: "Test",
      phone: "9000000000",
      mode: "Pickup",
      lines: [{ id: "MENU-001", quantity: 2 }],
      total: 178,
    };
    const save = (opts = {}) => submit(db, { ...input, ...opts }, items, now);
    try {
      await call("owner", "recipe", { sku, units: 6, product: "MENU-001" });
      const [a, b] = await Promise.all([save(), save()]);
      assert.equal(a.orderId, b.orderId);
      await assert.rejects(save({ total: 3 }));
      await assert.rejects(call("display", "accept", { id }));
      await call("cashier", "accept", { id });
      await assert.rejects(call("cook", "contact", { id }));
      const ticket = (await call("display", "board")).orders.find(
        (o) => o.id === id,
      );
      assert(ticket && !("paise" in ticket) && !("phone" in ticket));
      await call("cook", "prepare", { id });
      await call("cook", "ready", { id });
      const payment = {
        method: "upi",
        paise: 17800,
        ref: id.replaceAll("-", ""),
      };
      await assert.rejects(call("cook", "verify", { id, payment }));
      await call("cashier", "verify", { id, payment });
      await call("cashier", "complete", { id });
      const other = crypto.randomUUID();
      assert.notEqual((await save({ requestId: other })).orderId, a.orderId);
      await call("cashier", "accept", { id: other });
      await assert.rejects(call("cashier", "verify", { id: other, payment }));
      assert.equal((await db.doc("orders/" + other).get()).data().paid, false);
      const report = await call("owner", "report", { day });
      assert(report.payments.some((p) => p.id === id));
      assert.equal(report.usage.find((p) => p.id === id).units, 12);
      await limit(db, id, 1, now);
      await assert.rejects(limit(db, id, 1, now));
      const res = await fetch(
        "http://" +
          host +
          "/v1/projects/" +
          projectId +
          "/databases/cafe-orders/documents/contacts/" +
          id,
      );
      assert.equal(res.status, 403);
    } finally {
      await db.terminate();
    }
  },
);
