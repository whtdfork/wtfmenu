// Run only inside the project owner's Cloud Shell. No service-account keys.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
const projectId = "whtdfork-df24a";
const cloud = (...args) =>
  execFileSync("gcloud", args, { encoding: "utf8" }).trim();
const email = cloud("config", "get-value", "account");
const policy = JSON.parse(
  cloud("projects", "get-iam-policy", projectId, "--format=json"),
);
if (
  !policy.bindings.some(
    (b) =>
      b.role === "roles/owner" &&
      !b.condition &&
      b.members.includes("user:" + email),
  )
)
  throw Error("Run as the project owner");
initializeApp({ projectId });
const auth = getAuth();
const config = auth.projectConfigManager();
const mfa = (await config.getProjectConfig()).multiFactorConfig;
if (
  !mfa?.providerConfigs?.some(
    (p) => p.totpProviderConfig && p.state === "ENABLED",
  )
) {
  try {
    await config.updateProjectConfig({
      multiFactorConfig: {
        state: "ENABLED",
        factorIds: mfa?.factorIds || [],
        providerConfigs: [
          { state: "ENABLED", totpProviderConfig: { adjacentIntervals: 1 } },
        ],
      },
    });
  } catch {
    throw Error(
      "Enable Firebase Authentication with Identity Platform for TOTP and rerun. No automatic billing upgrade.",
    );
  }
}
let owner;
try {
  owner = await auth.getUserByEmail(email);
  if (!owner.emailVerified && !owner.customClaims?.wdfProvisioned)
    throw Error("Verify the existing owner email before setup");
} catch (e) {
  if (e.code !== "auth/user-not-found") throw e;
  owner = await auth.createUser({
    email,
    password: randomBytes(36).toString("base64url"),
  });
  await auth.setCustomUserClaims(owner.uid, { wdfProvisioned: true });
  console.log("New account. Use Reset password on the staff page.");
}
if (owner.disabled) throw Error("Owner account disabled");
const db = getFirestore("cafe-orders");
const ref = db.doc("staff/" + owner.uid);
await db.runTransaction(async (tx) => {
  const old = (await tx.get(ref)).data();
  if (old?.role === "owner" && old.active && old.email === email) return;
  if (old && (old.status !== "pending" || old.email !== email))
    throw Error("Review existing staff record");
  tx.set(ref, {
    email,
    role: "owner",
    status: "active",
    active: true,
    revision: (old?.revision ?? 0) + 1,
    createdAt: old?.createdAt ?? new Date(),
  });
});
await auth.setCustomUserClaims(owner.uid, {
  ...owner.customClaims,
  wdfProvisioned: true,
  menuEditor: true,
});
await db.terminate();
console.log(
  "Owner linked. Email verification and authenticator required for staff administration.",
);
