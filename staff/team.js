export function ask($, el, title, inputs, ok = "Confirm") {
  $("title").textContent = title;
  $("fields").replaceChildren();
  for (const [name, label, type = "text", choices] of inputs) {
    const field = el("label", label);
    const i = el(type === "role" ? "select" : "input", "");
    if (type === "role")
      for (const role of choices ?? [
        "cook",
        "cashier",
        "display",
        "manager",
        "accountant",
        "admin",
      ])
        i.add(new Option(role, role));
    i.name = name;
    if (type !== "role") i.type = type;
    i.required = true;
    if (type === "password" && name !== "current") {
      i.minLength = 12;
      i.maxLength = 128;
      i.autocomplete = "new-password";
    }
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

export async function renderTeam(context) {
  const { cards, api, auth, control, ask, notice, el } = context;
  const { members, actorRole } = await api("team");
  const choices = ["cook", "cashier", "display", "manager", "accountant"];
  if (actorRole === "owner") choices.push("admin");
  cards.replaceChildren();
  async function send(email) {
    try {
      const sdk = await import(
        "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js"
      );
      await sdk.sendPasswordResetEmail(auth, email);
      notice(
        "Password email requested. Ask the employee to check their inbox.",
      );
    } catch {
      notice("Employee saved. Email request failed. Retry from Staff access.");
    }
  }
  control(cards, "Create staff account", async () => {
    const values = await ask(
      "Create staff account",
      [
        ["name", "Full name"],
        ["email", "Email", "email"],
        ["role", "Role", "role", choices],
        ["password", "Unique temporary password (12+ characters)", "password"],
      ],
      "Create account",
    );
    if (!values) return;
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(values.email.trim().toLowerCase()),
    );
    const empId =
      "web-" +
      Array.from(new Uint8Array(digest).slice(0, 14), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
    try {
      await api("createWithPassword", { ...values, empId });
    } finally {
      values.password = "";
    }
    await renderTeam(context);
    notice(
      "Account created. Share the temporary password privately. Staff verify their email and choose a new password at first login.",
    );
  });
  control(cards, "Invite by email", async () => {
    const values = await ask(
      "Invite by email",
      [
        ["name", "Full name"],
        ["empId", "Employee ID"],
        ["email", "Employee email", "email"],
        ["phone", "Phone (digits only)", "tel"],
        ["role", "Role", "role", choices],
      ],
      "Create and invite",
    );
    if (!values) return;
    const { email } = await api("addStaff", values);
    await renderTeam(context);
    await send(email);
  });
  cards.append(
    el(
      "p",
      "Create an account with a temporary password, or invite by email and approve separately. Staff must verify their email and choose a private password.",
    ),
  );
  for (const m of members) {
    const card = el("article", "");
    card.append(
      el("h3", [m.name, m.empId, m.email || m.uid].filter(Boolean).join(" · ")),
      el("p", (m.role || "Unassigned") + " · " + m.status),
    );
    const actions = el("div", "");
    card.append(actions);
    cards.append(card);
    const target = { uid: m.uid, revision: m.revision };
    control(actions, "Activity log", async () => {
      const { events } = await api("history", target);
      const log = el("ol", "");
      for (const e of events)
        log.append(
          el(
            "li",
            new Date(e.time).toLocaleString() +
              " · " +
              e.action +
              " · " +
              e.actor,
          ),
        );
      card.querySelector("ol")?.remove();
      card.append(log);
    });
    if (m.status === "deleted") continue;
    if (m.managed && ["active", "pending", "setup"].includes(m.status))
      control(
        actions,
        m.status === "pending" ? "Resend invitation" : "Request password reset",
        async () => {
          if (!(await ask("Send password email to " + m.email + "?", [])))
            return;
          const { email } = await api("resetPassword", target);
          await send(email);
        },
      );
    const change = (action, label, role) =>
      control(actions, label, async () => {
        if (!(await ask(label + " · " + m.email + "?", [], label))) return;
        const result = await api(action, { ...target, role });
        if (result.revocationPending)
          notice(
            "Staff access blocked. Firebase token revocation failed. Contact the owner.",
          );
        await renderTeam(context);
      });
    if (["pending", "suspended"].includes(m.status)) {
      for (const role of choices) change("approve", "Approve as " + role, role);
    }
    if (m.status === "active") change("pause", "Pause");
    if (m.status === "paused") change("resume", "Resume");
    if (m.status !== "suspended") change("suspend", "Suspend");
    change("delete", "Permanently remove access");
  }
}
