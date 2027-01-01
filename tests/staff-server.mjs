// Loopback-only integration fixture. Real Firebase Auth and named Firestore
// emulators. Substitute only App Check, owner second factor and the menu feed.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(
  new URL("../staff-service/package.json", import.meta.url),
);
const projectId = "demo-cafe";
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8899");
Object.assign(process.env, {
  GCLOUD_PROJECT: projectId,
  FIREBASE_CONFIG: JSON.stringify({ projectId }),
  STAFF_ONLY: "false",
  CAFE_WEB_APP: "fixture",
});
const { handleRequest } = await import("../staff-service/index.mjs");
const auth = require("firebase-admin/auth").getAuth();
const db = require("firebase-admin/firestore").getFirestore("cafe-orders");
const owner = await auth.createUser({
  email: "owner@example.invalid",
  password: "practice-only-123",
  emailVerified: true,
});
await db
  .doc("staff/" + owner.uid)
  .create({
    email: owner.email,
    active: true,
    status: "active",
    role: "owner",
  });
const verify = auth.verifyIdToken.bind(auth);
auth.verifyIdToken = async (token, revoked) => {
  assert.equal(revoked, true);
  const user = await verify(token, revoked);
  if (user.uid === owner.uid) user.firebase.sign_in_second_factor = "totp";
  return user;
};
require("firebase-admin/app-check").getAppCheck().verifyToken = async (
  appId,
) => ({ appId });
const { sheet } = await import("../staff-service/catalog.mjs");
const original = globalThis.fetch;
globalThis.fetch = async (url, ...args) =>
  url === sheet
    ? new Response(readFileSync("order/menu.csv"))
    : original(url, ...args);
const express = require("express");
const app = express();
app.use(
  express.json({
    verify(req, res, buf) {
      req.rawBody = buf;
    },
  }),
);
app.post(["/staff", "/orders"], handleRequest);
app.get("/health", handleRequest);
app.listen(8191, "127.0.0.1", () => console.log("Fixture listening"));
