import { settings } from "../order/settings.js";
const $ = (id) => document.getElementById(id);
const money = (n) => "₹" + (n / 100).toFixed(2);
const el = (tag, text) => {
  const a = document.createElement(tag);
  a.textContent = text;
  return a;
};
const cards = $("cards");
let auth,
  signOut,
  appHeaders,
  board,
  view = "active",
  loading = false,
  busy = false,
  idle = Date.now();
const notice = (text) => ($("notice").textContent = text);
function control(parent, label, fn) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = async () => {
    if (busy) return;
    busy = true;
    b.disabled = true;
    try {
      await fn();
    } catch {
      notice("Could not confirm. Refresh the ticket before retrying.");
    } finally {
      busy = false;
      b.disabled = false;
    }
  };
  parent.append(b);
}
async function api(action, fields = {}) {
  const response = await fetch(
    settings.endpoint.replace(/\/orders$/, "/staff"),
    {
      method: "POST",
      headers: {
        ...(await appHeaders()),
        "Content-Type": "application/json",
        Authorization: "Bearer " + (await auth.currentUser.getIdToken()),
      },
      body: JSON.stringify({ action, ...fields }),
      signal: AbortSignal.timeout(12000),
    },
  );
  if (response.status === 403) {
    await logout();
    throw Error();
  }
  if (!response.ok) throw Error();
  return response.json();
}
async function logout() {
  cards.replaceChildren();
  $("paper").replaceChildren();
  $("modal").close();
  await signOut(auth);
  location.reload();
}
function ask(title, inputs, ok = "Confirm") {
  $("title").textContent = title;
  $("fields").replaceChildren();
  for (const [name, label, type = "text"] of inputs) {
    const field = el("label", label);
    const i = el("input", "");
    i.name = name;
    i.type = type;
    i.required = true;
    if (name === "reason") i.maxLength = 160;
    if (type === "number") {
      i.min = 0;
      i.step = 1;
    }
    field.append(i);
    $("fields").append(field);
  }
  $("confirm").textContent = ok;
  $("modal").showModal();
  return new Promise((resolve) => {
    $("action").onsubmit = (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.target));
      $("modal").close();
      resolve(values);
    };
    $("cancel").onclick = () => $("modal").close();
    $("modal").onclose = () => {
      $("fields").replaceChildren();
      resolve(null);
    };
  });
}
function printTicket(o, kot) {
  const rows = [
    "WHT D FORK",
    kot ? "KITCHEN TICKET" : o.paid ? "PAYMENT RECEIPT" : "UNPAID ORDER SLIP",
    o.orderId,
    o.mode + " " + o.table,
    "---------------------------",
  ];
  for (const i of o.items)
    rows.push(
      i.quantity +
        " x " +
        i.category +
        " / " +
        i.name +
        (kot ? "" : " " + money(i.quantity * i.unitPaise)),
    );
  if (o.notes) rows.push("Notes: " + o.notes);
  if (!kot)
    rows.push(
      "TOTAL " + money(o.paise),
      o.paid ? "Paid · " + o.method.toUpperCase() : "Pay at counter",
    );
  $("paper").textContent = rows.join("\n");
  window.print();
}
function render() {
  cards.replaceChildren();
  const kitchen = ["cook", "display"].includes(board.role);
  const orders = board.orders
    .filter(
      (o) =>
        (view === "history") === ["completed", "rejected"].includes(o.status),
    )
    .sort((a, b) => a.orderId.localeCompare(b.orderId));
  if (!orders.length) cards.append(el("p", "No tickets in this view."));
  for (const o of orders) {
    const card = el("article", "");
    card.className = o.status;
    card.append(
      el("h2", "#" + o.orderId.split("-").pop() + " · " + o.status),
      el("small", o.orderId + " / " + o.mode + " " + o.table),
    );
    for (const i of o.items)
      card.append(
        el(
          "p",
          i.quantity +
            " × " +
            i.category +
            " · " +
            i.name +
            (kitchen ? "" : "   " + money(i.unitPaise * i.quantity)),
        ),
      );
    if (o.notes) card.append(el("strong", o.notes));
    if (!kitchen)
      card.append(
        el(
          "h3",
          money(o.paise) + (o.paid ? " · Paid by " + o.method : " · Unpaid"),
        ),
      );
    if (o.reason) card.append(el("p", "Kitchen · " + o.reason));
    if (o.paymentIssue)
      card.append(el("strong", "Payment declined · " + o.paymentIssue));
    if (o.status === "review")
      card.append(
        el(
          "p",
          kitchen
            ? "Waiting for customer confirmation"
            : "Ask the customer before proceeding. Changed items require a new order.",
        ),
      );
    const buttons = el("div", "");
    card.append(buttons);
    cards.append(card);
    if (board.role === "display") continue;
    async function change(action, payment, reason) {
      await api(action, { id: o.id, payment, reason });
      await refresh(true);
    }
    const step = {
      pending: ["Accept", "accept"],
      accepted: ["Start cooking", "prepare"],
      preparing: ["Ready", "ready"],
      ready: ["Handed over", "complete"],
    }[o.status];
    const canCook = board.role !== "cashier";
    function withReason(label, action) {
      control(buttons, label, async () => {
        const answer = await ask(
          label + " · " + o.orderId,
          [["reason", "Reason (160 characters max)"]],
          label,
        );
        if (answer) await change(action, undefined, answer.reason);
      });
    }
    if (step && (o.status === "ready" ? !kitchen && o.paid : canCook))
      control(buttons, step[0], () => change(step[1]));
    if (canCook && o.status === "pending") {
      withReason("Request change", "review");
      withReason("Reject order", "reject");
    }
    if (!["pending", "review", "rejected"].includes(o.status))
      control(buttons, "Print KOT", () => printTicket(o, true));
    if (kitchen) continue;
    if (o.status === "review") {
      for (const [label, action] of [
        ["Keep original", "restore"],
        ["Cancel order", "cancel"],
      ]) {
        control(buttons, label, async () => {
          if (
            await ask(
              o.orderId + " · Customer agreed to " + label.toLowerCase() + "?",
              [],
              label,
            )
          )
            await change(action);
        });
      }
    }
    if (!o.paid && ["accepted", "preparing", "ready"].includes(o.status)) {
      withReason("Decline payment", "decline");
      for (const method of ["cash", "upi"])
        control(
          buttons,
          method === "cash" ? "Cash received" : "Verify UPI",
          async () => {
            const answer = await ask(
              o.orderId +
                " · " +
                money(o.paise) +
                (method === "cash"
                  ? " cash received?"
                  : " credited in merchant account?"),
              method === "upi" ? [["ref", "Merchant transaction ID"]] : [],
              "Verify payment",
            );
            if (answer)
              await change("verify", { method, paise: o.paise, ...answer });
          },
        );
    }
    if (o.status !== "rejected")
      control(buttons, o.paid ? "Print receipt" : "Print slip", () =>
        printTicket(o, false),
      );
    control(buttons, "Contact", async () => {
      const c = await api("contact", { id: o.id });
      await ask(c.name + " · " + c.phone, [], "Close");
    });
  }
}
async function report() {
  const r = await api("report", { day: board.day });
  const sales = el("article", ""),
    stock = el("article", "");
  sales.append(
    el("h2", "Verified payments"),
    el("h3", board.day + " · IST"),
    el("p", "Cash " + money(r.totals.cash) + " · UPI " + money(r.totals.upi)),
    el("h2", money(r.totals.cash + r.totals.upi)),
  );
  for (const p of r.payments)
    sales.append(
      el(
        "p",
        (p.orderId || p.id) +
          " · " +
          p.method +
          " " +
          money(p.paise) +
          " " +
          (p.ref || ""),
      ),
    );
  if (board.role === "cashier") return cards.replaceChildren(sales);
  stock.append(el("h2", "Stock counts"));
  const used = new Map();
  for (const i of r.usage) used.set(i.sku, (used.get(i.sku) || 0) + i.units);
  for (const [sku, n] of used) stock.append(el("p", sku + " · used " + n));
  for (const c of r.counts)
    stock.append(
      el(
        "p",
        c.sku +
          " · counted " +
          c.closing +
          " · expected " +
          c.expected +
          " · variance " +
          c.variance,
      ),
    );
  control(stock, "Record count", async () => {
    const a = await ask("Count stock", [
      ["sku", "Stock code"],
      ...["opening", "received", "waste", "closing"].map((k) => [
        k,
        k,
        "number",
      ]),
    ]);
    if (a) {
      for (const k of ["opening", "received", "waste", "closing"])
        a[k] = Number(a[k]);
      await api("count", a);
      await report();
    }
  });
  control(stock, "Set recipe", async () => {
    const a = await ask("Units per portion", [
      ["product", "Sheet ID e.g. MENU-001"],
      ["sku", "Stock code e.g. veg-momo"],
      ["units", "Units per serving (0 removes)", "number"],
    ]);
    if (a) {
      await api("recipe", { ...a, units: Number(a.units) });
      await report();
    }
  });
  for (const [id, recipe] of Object.entries(r.recipes))
    stock.append(
      el(
        "p",
        id +
          " · " +
          Object.entries(recipe)
            .map(([k, v]) => k + " × " + v)
            .join(", "),
      ),
    );
  cards.replaceChildren(sales, stock);
}
async function renderTeam() {
  const { members } = await api("team");
  cards.replaceChildren();
  if (!members.length) cards.append(el("p", "No staff requests yet."));
  for (const m of members) {
    const card = el("article", "");
    card.append(
      el("h3", m.email || m.uid),
      el("p", (m.role || "Unassigned") + " · " + m.status),
    );
    const actions = el("div", "");
    card.append(actions);
    cards.append(card);
    const change = (action, label, role) =>
      control(actions, label, async () => {
        if (!(await ask(label + " · " + m.email + "?", [], label))) return;
        await api(action, { uid: m.uid, revision: m.revision, role });
        await renderTeam();
      });
    if (["pending", "suspended"].includes(m.status)) {
      for (const role of ["cashier", "cook", "display"])
        change("approve", "Approve as " + role, role);
    }
    if (m.status === "active") change("pause", "Pause");
    if (m.status === "paused") change("resume", "Resume");
    if (m.status !== "suspended") change("suspend", "Suspend");
  }
}
async function refresh(force = false) {
  if (loading || (!force && busy)) return;
  loading = true;
  try {
    const next = await api(
      "board",
      force
        ? {}
        : { day: board?.day, role: board?.role, version: board?.version },
    );
    if (!next.unchanged) {
      const fresh =
        board &&
        next.orders.some((o) => !board.orders.some((p) => p.id === o.id));
      board = next;
      $("role").textContent = board.role;
      $("nav").hidden = false;
      $("history").hidden = ["display", "cook"].includes(board.role);
      $("team").hidden = board.role !== "owner";
      $("report").hidden = !["owner", "cashier"].includes(board.role);
      $("report").textContent =
        board.role === "cashier" ? "Daily sales" : "Sales & stock";
      if ($(view).hidden) view = "active";
      for (const k of ["active", "history", "report", "team"])
        $(k).setAttribute("aria-pressed", k === view);
      if (view === "team") await renderTeam();
      else if (view === "report") await report();
      else render();
      if (fresh) {
        document.title = "New ticket · Wht d Fork";
        if (window.Notification?.permission === "granted")
          try {
            new Notification("New Wht d Fork ticket");
          } catch {}
      }
    }
    notice(
      "Updated " + new Date().toLocaleTimeString() + " · " + board.day + " IST",
    );
  } catch {
    notice(
      "Updates unavailable. Check your connection and staff permissions before continuing.",
    );
  } finally {
    loading = false;
  }
}
async function start() {
  if (!settings.endpoint || !settings.appCheckKey) {
    location.replace("request.html");
    return;
  }
  const sdk =
    await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
  auth = (await import("../js/firebase-config.js")).auth;
  signOut = sdk.signOut;
  appHeaders = (await import("../order/check.js")).appHeaders;
  await sdk.setPersistence(auth, sdk.inMemoryPersistence);
  $("login").hidden = false;
  const owner = new URLSearchParams(location.search).has("owner");
  const form = $("login");
  let creating = false;
  $("register").hidden = owner;
  function mode(create) {
    creating = create;
    $("heading").textContent = owner
      ? "Admin Login"
      : create
        ? "Create account"
        : "Staff Login";
    $("submitLogin").textContent = create
      ? "Send verification email"
      : "Sign in";
    $("register").textContent = create ? "Back to sign in" : "Create account";
    form.password.autocomplete = create ? "new-password" : "current-password";
    form.password.minLength = create ? 12 : 1;
    form.password.value = "";
    notice(
      owner
        ? "Owner access requires an authenticator code."
        : create
          ? "Use at least 12 characters. Verify your email and sign in to request approval."
          : "Sign in after email verification to request or check access.",
    );
  }
  mode(false);
  $("register").onclick = () => mode(!creating);
  $("reset").onclick = async () => {
    if (!form.email.reportValidity()) return;
    try {
      await sdk.sendPasswordResetEmail(auth, form.email.value.trim());
    } catch {}
    notice(
      "If your account is eligible, check your inbox for reset instructions.",
    );
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    $("submitLogin").disabled = true;
    try {
      if (creating) {
        const { user } = await sdk.createUserWithEmailAndPassword(
          auth,
          form.email.value.trim(),
          form.password.value,
        );
        await sdk.sendEmailVerification(user);
        mode(false);
        notice(
          "Check your email. Verify the link, then sign in to request staff access.",
        );
        return;
      }
      try {
        await sdk.signInWithEmailAndPassword(
          auth,
          form.email.value,
          form.password.value,
        );
      } catch (error) {
        if (error.code !== "auth/multi-factor-auth-required") throw error;
        const resolver = sdk.getMultiFactorResolver(auth, error);
        const hint = resolver.hints.find((h) => h.factorId === "totp");
        if (!hint) throw error;
        const answer = await ask("Authenticator code", [
          ["otp", "6-digit code"],
        ]);
        if (!answer) return;
        await resolver.resolveSignIn(
          sdk.TotpMultiFactorGenerator.assertionForSignIn(hint.uid, answer.otp),
        );
      }
      if (!auth.currentUser.emailVerified) {
        if (await ask("Email verification required", [], "Resend verification"))
          await sdk.sendEmailVerification(auth.currentUser);
        notice("Verify your email before requesting access.");
        return;
      }
      const access = await api("access");
      if (access.status !== "active") {
        notice(
          {
            pending:
              "Request received. Wait for owner approval, then sign in again.",
            paused: "Access paused. Contact the owner.",
            suspended: "Account suspended. Contact the owner.",
          }[access.status] ||
            "Access restricted. Check your account and sign in again.",
        );
        return;
      }
      if (owner && access.role !== "owner") {
        notice("Use Staff Login for this account.");
        return;
      }
      if (owner) view = "team";
      form.hidden = true;
      $("exit").hidden = false;
      idle = Date.now();
      await refresh(true);
      if (!board) {
        await signOut(auth);
        form.hidden = false;
        return;
      }
      $("exit").onclick = logout;
      for (const k of ["active", "history", "report", "team"])
        $(k).onclick = () => {
          if (!loading) {
            view = k;
            refresh(true);
          }
        };
      $("full").onclick = () => document.documentElement.requestFullscreen();
      if (window.Notification)
        control($("nav"), "Enable alerts", () =>
          Notification.requestPermission(),
        );
      setInterval(() => {
        if (board.role !== "display" && Date.now() - idle > 1800000) logout();
        else refresh();
      }, 10000);
    } catch {
      notice("Sign-in failed. Check your account and authenticator.");
    } finally {
      if (!board) await signOut(auth);
      $("submitLogin").disabled = false;
      form.password.value = "";
    }
  };
}
for (const event of ["pointerdown", "keydown"])
  window.addEventListener(event, () => {
    idle = Date.now();
    document.title = "Wht d Fork · Counter";
  });
start().catch(() => notice("Cannot connect to Firebase. Check configuration."));
