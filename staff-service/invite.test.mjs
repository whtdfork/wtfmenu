import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { invite } from "./invite.mjs";
import { manage } from "./access.mjs";

test(
  "owner-only provisioning, partial retry, identity isolation and permanent removal",
  {
    skip:
      !process.env.FIREBASE_AUTH_EMULATOR_HOST ||
      !process.env.FIRESTORE_EMULATOR_HOST,
  },
  async () => {
    assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST, /^127\.0\.0\.1:\d+$/);
    assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^127\.0\.0\.1:\d+$/);
    const app = initializeApp({ projectId: "demo-cafe" });
    const db = getFirestore(app, "cafe-orders"),
      auth = getAuth(app);
    const id = crypto.randomUUID().slice(0,20),
      now = new Date();
    const owner = {
      uid: id,
      email: id + "@example.invalid",
      email_verified: true,
      auth_time: Math.floor(+now / 1000),
      firebase: { sign_in_second_factor: "totp" },
    };
    const body = {
      empId: id,
      name: "Fixture",
      email: "staff-" + owner.email,
      role: "cook",
      phone: "9000000000",
    };
    try {
      await db
        .doc("staff/" + id)
        .create({
          email: owner.email,
          role: "owner",
          active: true,
          status: "active",
        });
      const call = (user = owner, data = body, provider = auth) =>
        invite(db, provider, user, data, now);
      await assert.rejects(call({ ...owner, firebase: {} }));
      await assert.rejects(call(owner, { ...body, role: "owner" }));
      await assert.rejects(auth.getUserByEmail(body.email), {
        code: "auth/user-not-found",
      });
      const other = await auth.createUser({ email: "other-" + owner.email });
      await assert.rejects(
        call(owner, { ...body, empId: "other-" + id, email: other.email }),
        /Identity conflict/,
      );
      assert.equal((await db.doc("staff/" + other.uid).get()).exists, false);
      await assert.rejects(
        call(owner, body, {
          async createUser(data) {
            await auth.createUser(data);
            throw Error("lost reply");
          },
        }),
        /lost reply/,
      );
      const first = await call();
      assert.deepEqual(await call(), first);
      assert.equal(first.uid, (await auth.getUserByEmail(body.email)).uid);
      const target = db.doc("staff/" + first.uid);
      assert.equal((await target.get()).data().active, false);
      const change = (action, revision) =>
        manage(
          db,
          owner,
          { uid: first.uid, action, revision, role: "cook" },
          now,
        );
      await change("resetPassword", 0);
      await change("approve", 0);
      await assert.rejects(change("delete", 0));
      await target.update({ alert: { token: "fixture" } });
      assert.equal((await change("delete", 1)).revoke, true);
      assert.equal((await target.get()).data().alert, null);
      await assert.rejects(change("approve", 2));
      await assert.rejects(change("resetPassword", 2));
      await assert.rejects(call());
      assert.equal((await change("history", 2)).events.length, 4);
    } finally {
      await db.terminate();
    }
  },
);
