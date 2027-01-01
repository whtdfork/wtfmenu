import { randomUUID } from "node:crypto";
import { permitted } from "./access.mjs";

// Reserve a server-generated UID before the external call. A retry can only
// recover the identity created by this reservation, never adopt by email.
export async function invite(db, auth, user, b, now) {
  const email = String(b.email ?? "")
    .trim()
    .toLowerCase();
  const name = String(b.name ?? "").trim();
  const phone = String(b.phone ?? "").trim();
  const empId = String(b.empId ?? "").trim();
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !name ||
    name.length > 80 ||
    !["cook", "cashier", "display"].includes(b.role) ||
    !/^\+?[0-9]{7,15}$/.test(phone) ||
    !/^[a-zA-Z0-9_-]{1,32}$/.test(empId)
  )
    throw Error("Invalid employee");
  const profile = { email, name, phone, empId, role: b.role };
  const key = db.doc("employeeIds/" + empId);
  const owner = db.doc("staff/" + user.uid);
  async function guard(tx) {
    const who = (await tx.get(owner)).data();
    if (!user.email_verified || who?.role !== "owner" || !permitted(user, who))
      throw Error("Forbidden");
  }
  const uid = await db.runTransaction(async (tx) => {
    await guard(tx);
    const old = (await tx.get(key)).data();
    if (old) {
      if (Object.keys(profile).some((k) => profile[k] !== old[k]))
        throw Error("ID in use");
      return old.uid;
    }
    const uid = randomUUID();
    tx.create(key, { ...profile, uid });
    return uid;
  });
  const ref = db.doc("staff/" + uid);
  const previous = (await ref.get()).data();
  if (previous) {
    if (previous.status !== "pending" || previous.email !== email)
      throw Error("Already registered");
    return { uid, email };
  }
  try {
    await auth.createUser({
      uid,
      email,
      displayName: name,
      emailVerified: false,
    });
  } catch (err) {
    if (
      !["auth/uid-already-exists", "auth/email-already-exists"].includes(
        err.code,
      )
    )
      throw err;
    const existing = await auth.getUserByEmail(email);
    if (existing.uid !== uid || existing.disabled)
      throw Error("Identity conflict");
  }
  return db.runTransaction(async (tx) => {
    await guard(tx);
    const prior = (await tx.get(ref)).data();
    if (prior) {
      if (prior.status !== "pending" || prior.email !== email)
        throw Error("Already registered");
    } else {
      tx.create(ref, {
        ...profile,
        managed: true,
        active: false,
        status: "pending",
        createdAt: now,
        revision: 0,
      });
      tx.create(db.collection("accessHistory").doc(), {
        actor: user.uid,
        target: uid,
        action: "addStaff",
        at: now,
      });
    }
    return { uid, email };
  });
}
