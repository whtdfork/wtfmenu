const roles = ["cook", "cashier", "display", "manager", "accountant", "admin"];
export function teamActor(user, record) {
  return Boolean(
    user.email_verified &&
      user.firebase?.sign_in_second_factor &&
      ["owner", "admin"].includes(record?.role) &&
      permitted(user, record),
  );
}
export function canAssign(actor, role) {
  return (
    roles.includes(role) &&
    (actor === "owner" || (actor === "admin" && role !== "admin"))
  );
}
export function permitted(user, record) {
  return !!(
    record?.active === true &&
    (record.status === undefined || record.status === "active") &&
    (record.email ? record.email === user.email : record.role === "owner") &&
    (roles.includes(record.role) ||
      (record.role === "owner" && user.firebase?.sign_in_second_factor)) &&
    user.auth_time > (record.invalidBefore ?? 0)
  );
}
export async function requestAccess(db, user, now) {
  if (!user.email_verified || !user.email)
    throw Error("Verified email required");
  const ref = db.doc("staff/" + user.uid);
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    if (current) {
      if (
        current.managed &&
        current.status === "setup" &&
        current.email === user.email
      )
        return { status: "setup" };
      if (
        current.role === "admin" &&
        permitted(user, current) &&
        !user.firebase?.sign_in_second_factor
      )
        return { status: "enroll" };
      if (permitted(user, current))
        return { status: "active", role: current.role };
      if (
        current.role === "owner" &&
        current.active &&
        current.status === "active" &&
        current.email === user.email &&
        !user.firebase?.sign_in_second_factor
      )
        return { status: "enroll" };
      return {
        status: ["pending", "paused", "suspended"].includes(current.status)
          ? current.status
          : "restricted",
      };
    }
    return { status: "restricted" };
  });
}
export async function manage(db, user, b, now) {
  const owner = db.doc("staff/" + user.uid);
  return db.runTransaction(async (tx) => {
    const who = (await tx.get(owner)).data();
    if (!teamActor(user, who)) throw Error("Forbidden");
    if (b.action === "team") {
      const docs = (await tx.get(db.collection("staff"))).docs;
      return {
        actorRole: who.role,
        members: docs
          .filter(
            (d) =>
              d.id !== user.uid &&
              d.data().role !== "owner" &&
              (who.role === "owner" || canAssign(who.role, d.data().role)),
          )
          .map((d) => {
            const { email, role, status, revision } = d.data();
            const { name, empId, managed } = d.data();
            return {
              uid: d.id,
              email,
              role,
              status,
              revision,
              name,
              empId,
              managed,
            };
          }),
      };
    }
    if (
      typeof b.uid !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(b.uid) ||
      b.uid === user.uid
    )
      throw Error("Invalid target");
    const target = db.doc("staff/" + b.uid);
    const record = (await tx.get(target)).data();
    if (
      !record?.email ||
      record.role === "owner" ||
      (who.role === "admin" && !canAssign(who.role, record.role)) ||
      !Number.isInteger(b.revision) ||
      b.revision !== record.revision
    )
      throw Error("Refresh team");
    if (b.action === "history") {
      const events = await tx.get(
        db.collection("accessHistory").where("target", "==", b.uid),
      );
      return {
        events: events.docs
          .map((d) => {
            const { actor, action, at, updatedAt } = d.data();
            return { actor, action, time: (at ?? updatedAt)?.toMillis() ?? 0 };
          })
          .sort((a, b) => b.time - a.time),
      };
    }
    if (record.status === "deleted") throw Error("Removed");
    if (b.action === "resetPassword") {
      if (
        !record.managed ||
        !["pending", "active", "setup"].includes(record.status)
      )
        throw Error("Restricted");
      tx.create(db.collection("accessHistory").doc(), {
        actor: user.uid,
        target: b.uid,
        action: "resetRequested",
        at: now,
      });
      return { email: record.email };
    }
    const change = { revision: b.revision + 1, updatedAt: now };
    if (
      b.action === "approve" &&
      ["pending", "suspended"].includes(record.status) &&
      canAssign(who.role, b.role)
    ) {
      Object.assign(change, {
        role: b.role,
        status: record.setupCheck ? "setup" : "active",
        active: !record.setupCheck,
      });
    } else if (
      b.action === "resume" &&
      record.status === "paused" &&
      roles.includes(record.role)
    ) {
      Object.assign(change, {
        status: record.setupCheck ? "setup" : "active",
        active: !record.setupCheck,
      });
    } else if (
      b.action === "delete" ||
      (b.action === "pause" && record.status === "active") ||
      (b.action === "suspend" &&
        ["pending", "active", "paused", "setup"].includes(record.status))
    ) {
      Object.assign(change, {
        alert: null,
        ...(b.action === "delete" ? { setupCheck: null } : {}),
        status:
          b.action === "delete"
            ? "deleted"
            : b.action === "pause"
              ? "paused"
              : "suspended",
        active: false,
        invalidBefore: Math.floor(now.getTime() / 1000),
      });
    } else throw Error("Invalid transition");
    tx.update(target, change);
    tx.create(db.collection("accessHistory").doc(), {
      actor: user.uid,
      target: b.uid,
      action: b.action,
      previous: record.status,
      at: now,
      ...change,
    });
    return { ok: true, revoke: !!record.managed && change.active === false };
  });
}
