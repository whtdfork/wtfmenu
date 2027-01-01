import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { manage, requestAccess, permitted } from "./access.mjs";
const host = process.env.FIRESTORE_EMULATOR_HOST;
test(
  "only verified, approved users with current sessions can work",
  { skip: !host },
  async () => {
    assert.match(host, /^127\.0\.0\.1:\d+$/);
    const db = getFirestore(
      initializeApp({ projectId: "demo-cafe" }),
      "cafe-orders",
    );
    const now = new Date(),
      u = {
        uid: crypto.randomUUID(),
        email: "practice@example.org",
        email_verified: true,
        auth_time: 100,
      };
    const owner = {
      ...u,
      uid: crypto.randomUUID(),
      firebase: { sign_in_second_factor: "totp" },
    };
    const change = (action, revision, role = "cook", actor = owner) =>
      manage(db, actor, { action, revision, role, uid: u.uid }, now);
    try {
      await db.doc("staff/" + owner.uid).create({
        role: "owner",
        active: true,
        email: owner.email,
        status: "active",
      });
      assert.equal(
        (await requestAccess(db, { ...owner, firebase: {} }, now)).status,
        "enroll",
      );
      assert.equal((await requestAccess(db, owner, now)).status, "active");
      await assert.rejects(
        requestAccess(db, { ...u, email_verified: false }, now),
      );
      const status = async (actor = u) =>
        (await requestAccess(db, actor, now)).status;
      assert.equal(await status(), "restricted");
      assert.equal((await db.doc("staff/" + u.uid).get()).exists, false);
      await db
        .doc("staff/" + u.uid)
        .create({
          email: u.email,
          active: false,
          status: "pending",
          revision: 0,
        });
      assert.equal(await status(), "pending");
      await assert.rejects(change("approve", 0, "owner"));
      await assert.rejects(change("approve", 0, "cook", u));
      await assert.rejects(
        change("approve", 0, "cook", { ...owner, firebase: {} }),
      );
      await change("approve", 0);
      assert.equal(await status(), "active");
      assert.equal(
        await status({ ...u, email: "other@example.org" }),
        "restricted",
      );
      await assert.rejects(change("pause", 0));
      await change("pause", 1);
      assert.equal(await status(), "paused");
      await change("resume", 2);
      assert.equal(await status(), "restricted");
      assert.equal(
        await status({ ...u, auth_time: Math.floor(+now / 1000) + 5 }),
        "active",
      );
      await change("suspend", 3);
      await assert.rejects(change("resume", 4));
      assert.equal(await status(), "suspended");
      await change("approve", 4, "cashier");
      assert.equal(
        (await db.doc("staff/" + u.uid).get()).data().role,
        "cashier",
      );
    } finally {
      await db.terminate();
    }
  },
);
