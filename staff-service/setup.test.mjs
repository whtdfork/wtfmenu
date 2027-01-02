import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { finishSetup, verifier } from "./setup.mjs";
import { permitted, manage } from "./access.mjs";
import { staffOperation } from "./service.mjs";
const skip = !process.env.FIRESTORE_EMULATOR_HOST;
if (!skip)
  assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^127\.0\.0\.1:\d+$/);
const db = skip
  ? null
  : getFirestore(initializeApp({ projectId: "demo-cafe" }), "setup-test");
test(
  "setup denies unverified, stale, reused, replayed credentials and protects owners",
  { skip },
  async () => {
    const now = new Date(),
      uid = crypto.randomUUID(),
      email = uid + "@example.invalid";
    const ref = db.doc("staff/" + uid);
    const user = {
      uid,
      email,
      email_verified: true,
      firebase: { sign_in_provider: "password" },
      auth_time: Math.floor(+now / 1000),
    };
    const temp = "test-password-123",
      next = "new-password-123";
    const calls = [];
    const auth = {
      updateUser: async (id) => calls.push(id),
      revokeRefreshTokens: async (id) => calls.push(id),
    };
    await ref.create({
      email,
      status: "setup",
      active: false,
      role: "admin",
      revision: 0,
      managed: true,
      setupCheck: await verifier(temp),
    });
    assert(!permitted(user, (await ref.get()).data()));
    for (const fields of [
      { email_verified: false },
      { auth_time: user.auth_time - 301 },
      { email: "different@example.invalid" },
      { firebase: {} },
    ])
      await assert.rejects(
        finishSetup(db, auth, { ...user, ...fields }, next, now),
      );
    await assert.rejects(finishSetup(db, auth, user, temp, now));
    assert.equal(calls.length, 0);
    await finishSetup(db, auth, user, next, now);
    assert.deepEqual(calls, [uid, uid]);
    await assert.rejects(finishSetup(db, auth, user, next, now));
    const row = (await ref.get()).data();
    assert.equal(row.setupCheck, null);
    assert(!permitted(user, row));
    const fresh = { ...user, auth_time: row.invalidBefore + 1 };
    assert(permitted(fresh, row));
    await assert.rejects(manage(db, fresh, { action: "team" }, now));
    await ref.update({ role: "owner" });
    await assert.rejects(
      manage(
        db,
        { ...fresh, firebase: { sign_in_second_factor: "totp" } },
        { action: "delete", uid, revision: 1 },
        now,
      ),
    );
  },
);
test(
  "IST archive cursor, redaction, restricted roles and denied writes",
  { skip },
  async () => {
    const run = (role, fields = {}) =>
      staffOperation(
        db,
        { role, uid: "fixture" },
        { action: "archive", period: "2027-01", ...fields },
        new Date(),
      );
    const batch = db.batch();
    for (let i = 100; i < 127; i++) {
      const orderId = "WDF-20270102-" + i;
      batch.set(db.doc("orders/" + orderId), {
        orderId,
        paise: 700,
        phone: "private",
        status: "pending",
      });
    }
    await batch.commit();
    const first = await run("manager");
    assert.equal(first.orders.length, 25);
    assert(!("paise" in first.orders[0]));
    const second = await run("accountant", { after: first.next });
    assert.equal(second.orders.length, 2);
    assert.equal(second.orders[0].paise, 700);
    assert(!("phone" in second.orders[0]));
    for (const period of ["2027", "2027-01-02"])
      assert.equal((await run("owner", { period })).next, first.next);
    for (const role of ["cook", "display", "unknown"])
      await assert.rejects(run(role));
    for (const role of ["admin", "manager", "accountant"])
      await assert.rejects(run(role, { action: "accept", id: "fixture" }));
  },
);

import { invite } from "./invite.mjs";
import { requestAccess } from "./access.mjs";
test(
  "MFA, rank and target checks apply to every staff operation",
  { skip },
  async () => {
    const now = new Date(),
      people = {};
    for (const role of [
      "admin",
      "owner",
      "manager",
      "cook",
      "cashier",
      "accountant",
      "display",
      "peer",
    ]) {
      const uid = crypto.randomUUID(),
        email = uid + "@example.invalid";
      people[role] = {
        uid,
        email,
        email_verified: true,
        firebase: { sign_in_second_factor: "totp" },
        auth_time: Math.floor(+now / 1000),
      };
      await db
        .doc("staff/" + uid)
        .set({
          email,
          managed: true,
          revision: 0,
          role: role === "peer" ? "admin" : role,
          active: true,
          status: "active",
        });
    }
    const { owner, admin, peer, cook } = people;
    const act = (actor, target, action, role = "cook", revision = 0) =>
      manage(db, actor, { action, uid: target.uid, revision, role }, now);
    const weak = { ...admin, firebase: {} };
    assert.equal((await requestAccess(db, weak, now)).status, "enroll");
    for (const actor of [
      weak,
      people.manager,
      people.cashier,
      people.accountant,
      people.display,
      cook,
    ])
      await assert.rejects(act(actor, cook, "team"));
    const result = await act(admin, cook, "team");
    assert.equal(result.actorRole, "admin");
    assert(!result.members.some((x) => ["admin", "owner"].includes(x.role)));
    for (const target of [admin, owner, peer])
      for (const action of [
        "approve",
        "pause",
        "suspend",
        "resume",
        "resetPassword",
        "history",
        "delete",
      ])
        await assert.rejects(act(admin, target, action));
    await act(admin, cook, "suspend");
    for (const role of ["admin", "owner"])
      await assert.rejects(act(admin, cook, "approve", role, 1));
    await act(admin, cook, "approve", "manager", 1);
    await act(owner, peer, "suspend");
    await act(owner, peer, "approve", "admin", 1);
    const auth = {
      createUser: async () => {
        auth.created = true;
      },
    };
    const create = (actor, role) =>
      invite(
        db,
        auth,
        actor,
        {
          role,
          action: "addStaff",
          name: "Test",
          email: crypto.randomUUID() + "@example.invalid",
          phone: "9999999999",
          empId: crypto.randomUUID().slice(0, 20),
        },
        now,
      );
    for (const actor of [admin, people.manager, weak])
      await assert.rejects(create(actor, "admin"));
    await assert.rejects(create(owner, "owner"));
    await assert.rejects(create(people.manager, "cook"));
    await assert.rejects(create(weak, "cook"));
    assert(!auth.created);
    await create(admin, "cook");
    await create(owner, "admin");
    assert(auth.created);
  },
);
