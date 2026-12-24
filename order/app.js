import { catalog, sheet } from "./catalog.mjs";
import { settings } from "./settings.js";
const $ = (id) => document.getElementById(id);
const money = (n) => "₹" + n.toLocaleString("en-IN");
const details = $("details"),
  pay = $("pay");
const field = (name) => details.elements.namedItem(name);
const method = pay.elements.method;
const key = "wdf-basket-v1";
let items = [],
  category = "All",
  basket = {},
  requestId;
try {
  basket = JSON.parse(localStorage.getItem(key)) || {};
} catch {}
// Each photograph appears once, alongside the section it illustrates.
const spreads = [
  [
    "Momos",
    /momo/i,
    "green",
    { "Veg Momos": 0, "Paneer Momos": 1, "momo platter": 2 },
  ],
  [
    "Pizzas",
    /pizza|extra/i,
    "red",
    { "Pizza - Small": 4, "Pizza - Medium": 5, "Pizza - Large": 6 },
  ],
  [
    "Sides",
    /fries|balls|starter|nachos|bowl|dips/i,
    "green",
    { "French Fries": 3, Nachos: 11 },
  ],
  ["Pasta & breads", /pasta|garlic/i, "red", { Pasta: 8, "Garlic Bread": 7 }],
  [
    "Burgers & sandwiches",
    /burger|sandwich/i,
    "green",
    { Burger: 10, Sandwich: 9 },
  ],
  ["Combos", /combo/i, "red", {}],
  ["Drinks", /coffee|shakes|chai/i, "green", { Shakes: 12, "Hot Coffee": 13 }],
  ["Desserts", /kulfi|cream|brownie/i, "red", { Kulfi: 14, Brownie: 15 }],
  ["More", /.*/, "green", {}],
];
function spread(section) {
  return spreads.find(
    ([, match]) =>
      match.test(section) &&
      (!/combo/i.test(section) || match.source === "combo"),
  );
}
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, label, action) {
  const b = el("button", text);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.onclick = action;
  return b;
}
const chosen = () => items.filter((i) => basket[i.id]);
const fee = () =>
  field("mode").value === "Delivery" ? settings.deliveryFee : 0;
const subtotal = () => chosen().reduce((s, i) => s + i.price * basket[i.id], 0);
const total = () => subtotal() + fee();
function update() {
  try {
    localStorage.setItem(key, JSON.stringify(basket));
  } catch {}
  const count = Object.values(basket).reduce((a, b) => a + b, 0);
  $("dock").hidden = !count;
  $("review").textContent =
    count +
    " item" +
    (count === 1 ? "" : "s") +
    " · " +
    money(subtotal()) +
    "     View cart →";
  $("checkout").textContent = "Checkout · " + money(total()) + " →";
  $("fee").textContent = fee() ? "Delivery fee included · " + money(fee()) : "";
}
function product(item, cart = false) {
  const { id, name, price, category } = item;
  const article = el("article"),
    info = el("div"),
    controls = el("div", null, "quantity");
  const amount = el("b");
  if (cart) info.append(el("small", category));
  info.append(
    el("strong", name.replace(/(\d+) pcs/gi, "$1\u00a0pcs")),
    amount,
    controls,
  );
  article.append(info);
  function draw() {
    const n = basket[id] || 0;
    amount.textContent = money(price * (cart ? n : 1));
    function change(delta) {
      const next = n + delta;
      if (next > 99) return;
      if (next) basket[id] = next;
      else delete basket[id];
      update();
      if (cart && !next) {
        article.remove();
        if (!chosen().length) show("browse");
      } else draw();
    }
    const add = button(n ? "＋" : "Add +", "Add " + name, () => change(1));
    add.disabled = n === 99;
    controls.replaceChildren();
    if (n)
      controls.append(
        button("−", "Remove " + name, () => change(-1)),
        el("span", n),
      );
    controls.append(add);
  }
  draw();
  return article;
}
function render() {
  const q = $("search").value.toLowerCase().trim();
  const root = $("products");
  root.replaceChildren();
  const groups = new Map();
  for (const i of items) {
    if (category !== "All" && category !== spread(i.category)[0]) continue;
    if (
      !q
        .split(/\s+/)
        .every((word) =>
          (i.category + " " + i.name).toLowerCase().includes(word),
        )
    )
      continue;
    if (!groups.has(i.category)) {
      const grid = el("div", null, "grid");
      groups.set(i.category, grid);
    }
    groups.get(i.category).append(product(i));
  }
  for (const [title, , tone, pictures] of spreads) {
    const page = el("section", null, "spread " + tone);
    const columns = el("div", null, "columns");
    for (const [label, grid] of groups) {
      if (spread(label)[0] !== title) continue;
      const section = el("div", null, "chapter");
      if (!q && Object.hasOwn(pictures, label)) {
        const food = el("div", null, "food");
        const n = pictures[label];
        food.style.backgroundPosition =
          ((n % 4) * 100) / 3 + "% " + (Math.floor(n / 4) * 100) / 3 + "%";
        section.append(food);
      }
      section.append(el("h3", label), grid);
      columns.append(section);
    }
    if (columns.childElementCount) {
      page.append(el("h2", title), columns);
      root.append(page);
    }
  }
  if (!groups.size)
    root.append(el("p", "No dishes found. Try another name or choose All."));
}
function filter(value) {
  category = value;
  for (const btn of $("categories").children)
    btn.setAttribute("aria-pressed", btn.textContent === value);
  render();
  window.scrollTo(0, 0);
}
$("search").oninput = () => {
  filter("All");
  $("categories").scrollLeft = 0;
};
async function load() {
  let cached = false;
  try {
    const response = await fetch(sheet, {
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (error.error === "Refresh menu to review prices") {
        $("hint").textContent =
          "Prices changed. Reload the menu and review your cart.";
        $("edit").disabled = $("submit").disabled = false;
        return;
      }
      throw Error();
    }
    items = catalog(await response.text());
  } catch {
    cached = true;
    items = catalog(await (await fetch("order/menu.csv")).text());
  }
  basket = Object.fromEntries(
    items
      .filter(
        (i) =>
          Number.isInteger(basket[i.id]) &&
          basket[i.id] > 0 &&
          basket[i.id] <= 99,
      )
      .map((i) => [i.id, basket[i.id]]),
  );
  $("status").textContent =
    (cached ? "Saved menu · Confirm prices with staff. " : "") +
    items.length +
    " choices";
  for (const c of new Set([
    "All",
    ...spreads
      .map(([name]) => name)
      .filter((name) => items.some((i) => spread(i.category)[0] === name)),
  ])) {
    const btn = button(c, c, () => {
      $("search").value = "";
      filter(c);
      btn.scrollIntoView({ block: "nearest", inline: "center" });
    });
    $("categories").append(btn);
  }
  filter("All");
  update();
}
let scroll = 0;
function show(page) {
  if (!$("browse").hidden) scroll = window.scrollY;
  for (const id of ["browse", "cart", "payment"]) $(id).hidden = id !== page;
  if (page === "cart")
    $("lines").replaceChildren(...chosen().map((i) => product(i, true)));
  if (page === "browse") render();
  window.scrollTo(0, page === "browse" ? scroll : 0);
}
$("review").onclick = () => show("cart");
for (const b of document.querySelectorAll(".back"))
  b.onclick = () => show("browse");
$("edit").onclick = () => show("cart");
if (settings.delivery) field("mode").add(new Option("Delivery"));
field("mode").onchange = () => {
  const mode = field("mode").value;
  $("location").hidden = mode === "Pickup";
  field("location").required = mode !== "Pickup";
  field("location").pattern = ".*\\S.*";
  field("location").value = "";
  $("location").firstElementChild.textContent =
    mode === "Delivery" ? "Delivery address" : "Table number";
  update();
};
$("qr").onerror = () => {
  $("qr").hidden = true;
  $("hint").textContent =
    "QR unavailable. Choose pay in person or contact the restaurant.";
};
if (settings.qr || settings.upi) method.add(new Option("UPI"));
method.onchange = () => {
  $("upi").hidden = method.value !== "UPI";
  pay.elements.utr.disabled = $("upi").hidden;
  pay.elements.utr.required = !$("upi").hidden;
};
method.onchange();
details.onsubmit = (e) => {
  e.preventDefault();
  if (!chosen().length) return;
  requestId = crypto.randomUUID();
  pay.reset();
  method.onchange();
  $("total").textContent = money(total());
  $("summary").textContent =
    chosen()
      .map((i) => basket[i.id] + " × " + i.category + " · " + i.name)
      .join("\n") + (fee() ? "\nDelivery · " + money(fee()) : "");
  if (settings.qr) {
    $("qr").src = settings.qr;
    $("qr").hidden = false;
  }
  if (settings.upi) {
    $("launch").hidden = false;
    $("launch").href =
      "upi://pay?" +
      new URLSearchParams({
        pa: settings.upi,
        pn: "Wht D Fork",
        am: total().toFixed(2),
        cu: "INR",
        tn: "WDF " + requestId.slice(0, 8),
      });
  }
  $("submit").textContent = settings.endpoint
    ? "Submit order →"
    : "Continue to WhatsApp →";
  $("hint").textContent = settings.endpoint
    ? "The restaurant will confirm your order."
    : "Send the prepared message in WhatsApp to request your order. Wait for restaurant confirmation.";
  if (settings.endpoint)
    $("hint").textContent =
      "We save your name, phone and order to prepare and confirm it. Payment is verified at the counter.";
  show("payment");
};
pay.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(details));
  const payment = Object.fromEntries(new FormData(pay));
  const lines = chosen().map((i) => ({ id: i.id, quantity: basket[i.id] }));
  if (!settings.endpoint) {
    const msg = [
      "Wht D Fork · " + requestId.slice(0, 8),
      data.mode + " " + data.location,
      data.customer + " · " + data.phone,
      ...chosen().map(
        (i) =>
          basket[i.id] +
          " × " +
          i.category +
          " · " +
          i.name +
          " " +
          money(i.price * basket[i.id]),
      ),
      fee() ? "Delivery " + money(fee()) : "",
      "Total " + money(total()),
      data.notes ? "Notes: " + data.notes : "",
      payment.utr
        ? "UPI pending verification · UTR " + payment.utr
        : payment.method,
      "Please confirm availability and total.",
    ]
      .filter(Boolean)
      .join("\n");
    $("hint").textContent =
      "Send the message in WhatsApp. If you already sent it, wait for confirmation before ordering again.";
    location.href =
      "https://wa.me/" +
      window.SITE_CONFIG.whatsappNumber +
      "?text=" +
      encodeURIComponent(msg);
    return;
  }
  $("submit").disabled = true;
  $("edit").disabled = true;
  try {
    const payload = { lines, ...data, total: total() };
    const fingerprint = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(JSON.stringify(payload)),
        ),
      ),
    ).join("-");
    const retryKey = "wdf-current-order";
    const previous = JSON.parse(sessionStorage.getItem(retryKey) || "null");
    if (previous?.fingerprint === fingerprint) requestId = previous.requestId;
    sessionStorage.setItem(
      retryKey,
      JSON.stringify({ fingerprint, requestId }),
    );
    const verification = settings.appCheckKey
      ? await (await import("./check.js")).appHeaders()
      : {};
    const response = await fetch(settings.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...verification },
      body: JSON.stringify({
        requestId,
        lines,
        ...data,
        ...payment,
        total: total(),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (error.error === "Refresh menu to review prices") {
        $("hint").textContent =
          "Prices changed. Reload the menu and review your cart.";
        $("edit").disabled = $("submit").disabled = false;
        return;
      }
      throw Error();
    }
    const { orderId } = await response.json();
    if (!orderId) throw Error();
    sessionStorage.removeItem(retryKey);
    const summary = $("summary").textContent;
    const amount = money(total());
    const share = el("a", "Share saved order on WhatsApp");
    share.href =
      "https://wa.me/" +
      window.SITE_CONFIG.whatsappNumber +
      "?text=" +
      encodeURIComponent(
        [
          "Wht d Fork · " + orderId,
          data.mode + " " + data.location,
          summary,
          amount,
          "Already submitted. Please confirm this order.",
        ].join("\n"),
      );
    share.id = "launch";

    basket = {};
    update();
    $("payment").replaceChildren(
      el("h1", "Order received"),
      el("p", "Reference " + orderId + " · Awaiting restaurant confirmation."),
      el("p", summary),
      el("h2", amount + " · Pay at counter"),
      share,
      button("Print order slip", "Print order slip", () => window.print()),
      button("Back to menu", "Back to menu", () => location.reload()),
    );
  } catch {
    $("hint").textContent =
      "Could not confirm submission. Check with the restaurant before retrying. Do not pay again.";
    $("submit").disabled = false;
    $("edit").disabled = false;
  }
};
load().catch(() => {
  $("status").textContent =
    "Menu unavailable. Please reload or use the classic menu.";
});
