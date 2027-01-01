import { isDeepStrictEqual } from "node:util";
// Server-only domain logic. The caller must supply a verified staff identity,
// a trusted clock, a validated catalogue and an atomic transaction adapter.
// tx.get(path) returns document data or undefined. tx.create must never overwrite.
function check(ok, reason) {
  if (!ok) throw Error(reason);
}
function integer(n, max = 1_000_000) {
  check(
    Number.isSafeInteger(n) && n > 0 && n <= max,
    "Invalid quantity or amount",
  );
  return n;
}
function key(id) {
  check(
    typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id),
    "Invalid ID",
  );
  return id;
}
export function businessDate(now) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    now,
  );
}
export async function place(tx, input, products, now) {
  const { requestId, customer, phone, mode, lines } = input;
  check(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      key(requestId),
    ),
    "Invalid request",
  );
  check(
    typeof customer === "string" &&
      customer.trim() &&
      customer.length <= 60 &&
      typeof phone === "string" &&
      /^[6-9]\d{9}$/.test(phone),
    "Invalid contact",
  );
  check(["Pickup", "Dine-in"].includes(mode), "Unsupported mode");
  const table = mode === "Dine-in" ? key(input.location) : "";
  check(table.length <= 12, "Invalid table");
  const notes = input.notes ?? "";
  check(typeof notes === "string" && notes.length <= 180, "Invalid notes");
  check(
    Array.isArray(lines) && lines.length && lines.length <= 40,
    "Invalid cart",
  );
  const seen = new Set();
  const items = lines.map(({ id, quantity }) => {
    const p = products.get(key(id));
    check(
      p && p.available !== false && !seen.has(id),
      "Unavailable or duplicate item",
    );
    seen.add(id);
    return {
      id,
      name: p.name,
      category: p.category,
      quantity: integer(quantity, 99),
      unitPaise: integer(p.price * 100),
      recipe: p.recipe ?? {},
    };
  });
  const paise = integer(
    items.reduce((sum, i) => sum + i.unitPaise * i.quantity, 0),
    10_000_000,
  );
  check(input.total * 100 === paise, "Review updated prices");
  const path = "orders/" + requestId;
  const old = await tx.get(path);
  const contact = { name: customer.trim(), phone: "+91" + phone };
  const draft = { mode, table, notes, items, paise };
  if (input.method === "UPI") {
    check(typeof input.utr === "string" && /^[0-9]{12}$/.test(input.utr), "Invalid UPI reference");
    draft.pendingUtr = input.utr;
  } else {
    check((input.method === undefined || input.method === "Pay in person") && !input.utr, "Invalid payment method");
  }
  if (old) {
    check(old.pendingUtr === draft.pendingUtr, "Changed payment request");
    const saved = await tx.get("contacts/" + requestId);
    check(
      saved?.phone === contact.phone &&
        saved.name === contact.name &&
        Object.keys(draft).every((k) => isDeepStrictEqual(old[k], draft[k])),
      "Request ID already used",
    );
    return { orderId: old.orderId };
  }
  const day = businessDate(now);
  const counter = "orderCounters/" + day;
  const number = integer(((await tx.get(counter))?.number ?? 0) + 1);
  const orderId =
    "WDF-" + day.replaceAll("-", "") + "-" + String(number).padStart(3, "0");
  tx.set(counter, { number });
  tx.create(path, {
    ...draft,
    orderId,
    day,
    createdAt: now,
    status: "pending",
    paid: false,
  });
  tx.create(
    "kitchen/" + requestId,
    kitchenTicket({ ...draft, orderId, createdAt: now, status: "pending" }),
  );
  tx.create("contacts/" + requestId, contact);
  return { orderId };
}
export function kitchenTicket(order) {
  const { orderId, mode, table, notes, status, items } = order;
  return {
    orderId,
    createdAt: order.createdAt,
    mode,
    table,
    notes,
    status,
    items: items.map(({ name, category, quantity }) => ({
      name,
      category,
      quantity,
    })),
  };
}
export async function act(tx, id, staff, action, now, payment = {}, reason) {
  const path = "orders/" + key(id);
  const cashier = ["owner", "cashier"].includes(staff.role);
  check(
    staff.role === "owner" ||
      (cashier &&
        ["verify", "decline", "complete", "restore", "cancel"].includes(
          action,
        )) ||
      (staff.role === "cook" &&
        ["accept", "reject", "review", "prepare", "ready"].includes(action)),
    "Forbidden",
  );
  const order = await tx.get(path);
  check(order, "Unknown order");
  const actor = key(staff.uid);
  const event = { actor, at: now, action };
  if (["reject", "review", "decline"].includes(action)) {
    check(
      typeof reason === "string" && reason.trim() && reason.length <= 160,
      "Reason required",
    );
    event.reason = reason.trim();
  }
  if (action === "decline") {
    check(
      ["accepted", "preparing", "ready"].includes(order.status) && !order.paid,
      "Cannot decline",
    );
    order.paymentIssue = event.reason;
  } else if (action === "verify") {
    delete order.paymentIssue;
    check(
      ["accepted", "preparing", "ready"].includes(order.status) && !order.paid,
      "Cannot verify",
    );
    check(
      ["cash", "upi"].includes(payment.method) && payment.paise === order.paise,
      "Payment mismatch",
    );
    const ref =
      payment.method === "upi" ? key(payment.ref).toUpperCase() : null;
    if (ref) check(/^[A-Z0-9]{6,40}$/.test(ref), "Invalid transaction");
    if (ref) tx.create("merchantReferences/" + ref, { id });
    tx.create("payments/" + id, {
      orderId: order.orderId,
      actor,
      at: now,
      day: businessDate(now),
      method: payment.method,
      ref,
      paise: order.paise,
    });
    order.paid = true;
    order.method = payment.method;
    order.paymentDay = businessDate(now);
  } else {
    const next = {
      review: ["pending", "review"],
      restore: ["review", "pending"],
      cancel: ["review", "rejected"],
      accept: ["pending", "accepted"],
      prepare: ["accepted", "preparing"],
      ready: ["preparing", "ready"],
      complete: ["ready", "completed"],
      reject: ["pending", "rejected"],
    }[action];
    check(
      Array.isArray(next) && order.status === next[0],
      "Invalid transition",
    );
    if (action === "complete") check(order.paid, "Payment required");
    if (action === "prepare") {
      const usage = new Map();
      for (const line of order.items) {
        for (const [sku, units] of Object.entries(line.recipe)) {
          usage.set(
            key(sku),
            (usage.get(sku) ?? 0) + integer(units) * line.quantity,
          );
        }
      }
      for (const [sku, units] of usage)
        tx.create("stockUsage/" + id + "/ingredients/" + sku, {
          id,
          sku,
          units,
          actor,
          at: now,
          day: businessDate(now),
        });
    }
    order.status = next[1];
    if (action === "review" || action === "reject") order.reason = event.reason;
    if (action === "restore") delete order.reason;
    if (!["completed", "rejected"].includes(order.status))
      tx.set("kitchen/" + id, kitchenTicket(order));
    else tx.delete("kitchen/" + id);
  }
  order.updatedAt = now;
  tx.set(path, order);
  tx.create(path + "/events/" + crypto.randomUUID(), event);
}
export function reconcile({ opening, received, used, waste, closing }) {
  for (const n of [opening, received, used, waste, closing])
    check(Number.isSafeInteger(n) && n >= 0, "Invalid count");
  const expected = opening + received - used - waste;
  return { expected, variance: closing - expected };
}
