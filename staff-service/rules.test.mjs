import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  getDoc,
  getDocs,
  collection,
  doc,
  query,
  where,
  setDoc,
  deleteDoc,
  setLogLevel,
} from "firebase/firestore";
setLogLevel("silent");
test("default database policy on isolated emulator", async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-wdf-policy",
    firestore: {
      host: "127.0.0.1",
      port: 8898,
      rules: readFileSync("../security/default.firestore.rules", "utf8"),
    },
  });
  try {
    const anon = env.unauthenticatedContext().firestore();
    const user = (uid, claims = {}) =>
      env
        .authenticatedContext(uid, { email_verified: true, ...claims })
        .firestore();
    const basic = user("basic"),
      editor = user("editor", { menuEditor: true }),
      unverified = user("unverified", {
        menuEditor: true,
        email_verified: false,
      });
    const controller = user("control", { tvController: true }),
      display = user("tv", { tvDisplay: true });
    for (const path of [
      "menu/dynamic_cards",
      "settings/site_settings",
      "moments/current",
    ]) {
      await assertSucceeds(setDoc(doc(editor, path), { isActive: true }));
      await assertSucceeds(getDoc(doc(anon, path)));
      for (const client of [basic, anon, unverified, controller]) {
        await assertFails(setDoc(doc(client, path), { isActive: false }));
        await assertFails(deleteDoc(doc(client, path)));
      }
    }
    await assertSucceeds(
      setDoc(doc(editor, "moments/draft"), { isActive: false }),
    );
    await assertFails(getDoc(doc(anon, "moments/draft")));
    await assertSucceeds(
      getDocs(
        query(collection(anon, "moments"), where("isActive", "==", true)),
      ),
    );
    await assertFails(getDocs(collection(anon, "moments")));
    for (const path of [
      "displaySlides/a",
      "slides/a",
      "remoteButtonConfigs/a",
      "remoteCommands/a",
    ]) {
      await assertSucceeds(setDoc(doc(controller, path), { test: true }));
      await assertSucceeds(getDoc(doc(display, path)));
      await assertFails(getDoc(doc(anon, path)));
      for (const client of [anon, basic, display, editor])
        await assertFails(setDoc(doc(client, path), { test: true }));
    }
    await assertSucceeds(getDocs(collection(editor, "customerEvents")));
    for (const client of [anon, basic, display, controller])
      await assertFails(getDocs(collection(client, "customerEvents")));
    for (const client of [anon, basic, editor, controller, display]) {
      await assertFails(
        setDoc(doc(client, "customerEvents/test"), { test: true }),
      );
      for (const path of [
        "orders/a",
        "contacts/a",
        "payments/a",
        "staff/a",
        "menu/private",
        "settings/private",
        "menu/dynamic_cards/private/a",
      ]) {
        await assertFails(getDoc(doc(client, path)));
        await assertFails(setDoc(doc(client, path), { test: true }));
      }
    }
  } finally {
    await env.cleanup();
  }
});
import { eventRecord } from "./event.mjs";
import assert from "node:assert/strict";
test("analytics excludes unrelated client fields and validates event types", () => {
  const event = {
    eventType: "MENU_OPEN",
    sessionId: crypto.randomUUID(),
    userAgent: "test",
    phone: "test",
    referrer: "test",
  };
  const record = eventRecord(event, new Date());
  for (const key of ["userAgent", "phone", "referrer"])
    assert(!Object.hasOwn(record, key));
  assert.throws(() => eventRecord({ ...event, eventType: "OTHER" }));
  assert.throws(() =>
    eventRecord({
      ...event,
      eventType: "MENU_PAGE_VIEW",
      pageViewed: "<invalid>",
    }),
  );
});

test("staff activity is read-only and requires a current approved shift", async () => {
  // Rules unit testing uses the default database in this isolated emulator.
  const rules = readFileSync("firestore.rules", "utf8").replace(
    "'cafe-orders'",
    "'(default)'",
  );
  const env = await initializeTestEnvironment({
    projectId: "demo-wdf-signal",
    firestore: { host: "127.0.0.1", port: 8898, rules },
  });
  try {
    const seed = (active) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, "staff/u"), {
          active,
          role: "cook",
          email: "staff@example.org",
        });
        await setDoc(doc(db, "config/activity"), { version: "test" });
      });
    await seed(true);
    const user = (age) =>
      env
        .authenticatedContext("u", {
          email: "staff@example.org",
          email_verified: true,
          auth_time: Math.floor(Date.now() / 1000) - age,
        })
        .firestore();
    const db = user(10);
    await assertSucceeds(getDoc(doc(db, "config/activity")));
    await assertFails(getDoc(doc(user(43201), "config/activity")));
    await assertFails(
      getDoc(doc(env.unauthenticatedContext().firestore(), "config/activity")),
    );
    await assertFails(setDoc(doc(db, "config/activity"), { version: "bad" }));
    await assertFails(getDoc(doc(db, "orders/one")));
    await seed(false);
    await assertFails(getDoc(doc(db, "config/activity")));
  } finally {
    await env.cleanup();
  }
});
