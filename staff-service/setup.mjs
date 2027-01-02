import { randomUUID, scrypt } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
export async function verifier(password, salt = randomUUID()) {
  if (
    typeof password !== "string" ||
    password.trim().length < 12 ||
    password.length > 128
  )
    throw Error("Password length");
  return { salt, hash: (await derive(password, salt, 32)).toString("base64") };
}
export async function finishSetup(db, auth, user, password, now) {
  if (
    !user.email_verified ||
    !user.email ||
    user.firebase?.sign_in_provider !== "password" ||
    !(user.auth_time >= +now / 1000 - 300)
  )
    throw Error("Recent verified login required");
  const ref = db.doc("staff/" + user.uid);
  const nonce = randomUUID();
  const record = (await ref.get()).data();
  if (
    !record?.managed ||
    record.status !== "setup" ||
    !record.setupCheck ||
    record.email !== user.email ||
    record.active ||
    user.auth_time <= (record.invalidBefore ?? 0)
  )
    throw Error("Restricted");
  if (
    (await verifier(password, record.setupCheck.salt)).hash ===
    record.setupCheck.hash
  )
    throw Error("Choose a new password");
  await db.runTransaction(async (tx) => {
    const fresh = (await tx.get(ref)).data();
    if (
      fresh.revision !== record.revision ||
      fresh.status !== "setup" ||
      fresh.setupUntil > +now
    )
      throw Error("Stale");
    tx.update(ref, { setupNonce: nonce, setupUntil: +now + 120000 });
  });
  // Never retry Auth side effects in Firestore transactions. Remain locked on failure.
  await auth.updateUser(user.uid, { password });
  await auth.revokeRefreshTokens(user.uid);
  await db.runTransaction(async (tx) => {
    const fresh = (await tx.get(ref)).data();
    if (
      fresh.setupNonce !== nonce ||
      fresh.revision !== record.revision ||
      fresh.status !== "setup"
    )
      throw Error("Stale");
    tx.update(ref, {
      setupCheck: null,
      setupNonce: null,
      setupUntil: 0,
      status: "active",
      active: true,
      revision: fresh.revision + 1,
      updatedAt: now,
      invalidBefore: Math.floor(Date.now() / 1000),
    });
    tx.create(db.collection("accessHistory").doc(), {
      actor: user.uid,
      target: user.uid,
      action: "passwordSetup",
      at: now,
    });
  });
  return { ok: true };
}
