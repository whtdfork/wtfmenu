import { createHash } from "node:crypto";
import { place, act, businessDate, reconcile } from "./orders.mjs";
import { runAtomic } from "./firestore.mjs";
import { catalog, sheet } from "./catalog.mjs";
const digest = (s) => createHash("sha256").update(s).digest("hex");
const requireValid = (v) => {
  if (!v) throw Error("Invalid request");
};
const validSku = (s) => typeof s === "string" && /^[a-zA-Z0-9-]{1,48}$/.test(s);
const count = (x) => Number.isSafeInteger(x) && x >= 0 && x <= 100000000;
const data = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
let cache;
export async function menu() {
  if (cache?.until > Date.now()) return cache.items;
  const response = await fetch(sheet, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw Error("Catalogue unavailable");
  const items = catalog(await response.text());
  cache = { items, until: Date.now() + 60000 };
  return items;
}
export async function limit(db, source, max, now) {
  const window = Math.floor(now.getTime() / 600000);
  const ref = db.doc("limits/" + digest(window + ":" + source));
  await db.runTransaction(async (tx) => {
    const used = (await tx.get(ref)).data()?.used ?? 0;
    if (used >= max) throw Error("Too many requests");
    tx.set(ref, {
      used: used + 1,
      expires: new Date(now.getTime() + 86400000),
    });
  });
}
export async function submit(db, body, items, now) {
  requireValid(
    typeof body.total === "number" && typeof body.phone === "string",
  );
  return runAtomic(db, async (tx) => {
    const recipes = (await tx.get("config/recipes")) ?? {};
    const products = new Map(
      items.map((p) => [p.id, { ...p, recipe: recipes[p.id] || {} }]),
    );
    const result = await place(tx, body, products, now);
    tx.set("config/activity", { at: now, version: crypto.randomUUID() });
    return result;
  });
}
export async function staffOperation(db, staff, b, now) {
  const { uid, role } = staff;
  requireValid(
    [
      "cook",
      "cashier",
      "owner",
      "display",
      "manager",
      "admin",
      "accountant",
    ].includes(role),
  );
  const day = businessDate(now);
  const kitchen = ["cook", "display", "manager", "admin"].includes(role);
  if (["accountant", "manager", "admin"].includes(role))
    requireValid(["board", "report", "archive"].includes(b.action));
  if (b.action === "archive") {
    requireValid(
      ["owner", "manager", "accountant", "admin", "cashier"].includes(role),
    );
    requireValid(
      typeof b.period === "string" &&
        /^20[0-9]{2}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$/.test(
          b.period,
        ),
    );
    const prefix = "WDF-" + b.period.replaceAll("-", "");
    if (b.after)
      requireValid(
        typeof b.after === "string" &&
          b.after.startsWith(prefix) &&
          /^WDF-[0-9]{8}-[0-9]+$/.test(b.after),
      );
    let query = db
      .collection("orders")
      .orderBy("orderId", "desc")
      .endAt(prefix);
    query = b.after ? query.startAfter(b.after) : query.startAt(prefix + "~");
    const rows = data(await query.limit(26).get());
    return {
      orders: rows
        .slice(0, 25)
        .map(({ orderId, status, paid, paise, createdAt }) => ({
          orderId,
          status,
          createdAt,
          ...(role === "manager" ? {} : { paid, paise }),
        })),
      next: rows.length > 25 ? rows[24].orderId : null,
    };
  }
  if (b.action === "board") {
    const version =
      (await db.doc("config/activity").get()).data()?.version || "start";
    if (b.version === version && b.day === day && b.role === role)
      return { unchanged: true };
    if (role === "accountant") return { version, role, day, orders: [] };
    if (kitchen)
      return {
        version,
        day,
        role,
        orders: data(await db.collection("kitchen").get()),
      };
    const orders = db.collection("orders");
    const [today, open] = await Promise.all([
      orders.where("day", "==", day).get(),
      orders
        .where("status", "in", [
          "pending",
          "review",
          "accepted",
          "preparing",
          "ready",
        ])
        .get(),
    ]);
    const list = [
      ...new Map(
        [...data(today), ...data(open)].map((o) => [o.id, o]),
      ).values(),
    ];
    return {
      version,
      day,
      role,
      orders: list.filter((o) => role === "owner" || o.status !== "pending"),
    };
  }
  if (b.action === "contact") {
    requireValid(!kitchen && validSku(b.id));
    const contact = (await db.doc("contacts/" + b.id).get()).data();
    requireValid(contact);
    await db.collection("contactAccess").add({ uid, id: b.id, at: now });
    return contact;
  }
  if (b.action === "report") {
    requireValid(
      (["owner", "admin", "accountant"].includes(role) ||
        (role === "cashier" && b.day === day)) &&
        /^\d{4}-\d{2}-\d{2}$/.test(b.day),
    );
    const payments = data(
      await db.collection("payments").where("day", "==", b.day).get(),
    );
    const totals = { cash: 0, upi: 0 };
    for (const p of payments) totals[p.method] += p.paise;
    if (role === "cashier") return { payments, totals };
    if (role !== "owner") return { payments: [], totals };
    const usage = data(
      await db.collectionGroup("ingredients").where("day", "==", b.day).get(),
    );
    const counts = data(
      await db.collection("counts").where("day", "==", b.day).get(),
    );
    return {
      payments,
      totals,
      usage,
      counts,
      recipes: (await db.doc("config/recipes").get()).data() || {},
    };
  }
  if (b.action === "recipe") {
    requireValid(
      role === "owner" &&
        validSku(b.sku) &&
        validSku(b.product) &&
        count(b.units) &&
        b.units <= 1000000,
    );
    return db.runTransaction(async (tx) => {
      const ref = db.doc("config/recipes");
      const recipes = (await tx.get(ref)).data() || {};
      const recipe = recipes[b.product] ?? {};
      if (b.units) recipe[b.sku] = b.units;
      else delete recipe[b.sku];
      requireValid(Object.keys(recipe).length <= 8);
      recipes[b.product] = recipe;
      tx.set(ref, recipes);
      tx.create(db.collection("recipeHistory").doc(), {
        uid,
        at: now,
        product: b.product,
        recipe,
      });
      return { ok: true };
    });
  }
  if (b.action === "count") {
    requireValid(role === "owner" && validSku(b.sku));
    const { opening, received, waste, closing, sku } = b;
    requireValid([opening, received, waste, closing].every(count));
    const usage = db.collectionGroup("ingredients").where("day", "==", day);
    return db.runTransaction(async (tx) => {
      const used = data(await tx.get(usage))
        .filter((i) => i.sku === sku)
        .reduce((s, i) => s + i.units, 0);
      const record = {
        opening,
        received,
        used,
        waste,
        closing,
        sku,
        day,
        uid,
        at: now,
      };
      const result = reconcile(record);
      tx.create(db.collection("counts").doc(), { ...record, ...result });
      return result;
    });
  }
  requireValid(role !== "display" && validSku(b.id));
  return runAtomic(db, async (tx) => {
    await act(tx, b.id, staff, b.action, now, b.payment, b.reason);
    tx.set("config/activity", { at: now, version: crypto.randomUUID() });
    return { ok: true };
  });
}
