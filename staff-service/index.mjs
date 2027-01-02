import { finishSetup } from "./setup.mjs";
import { invite } from "./invite.mjs";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { recipients } from "./alerts.mjs";
import { teamActor, manage, permitted, requestAccess } from "./access.mjs";
import { verifiedApp } from "./verify-app.mjs";
import { eventRecord } from "./event.mjs";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getAppCheck } from "firebase-admin/app-check";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { limit, menu, staffOperation, submit } from "./service.mjs";
initializeApp();
const db = getFirestore("cafe-orders");
const options = {
  region: "asia-south1",
  cors: ["https://whtdfork.github.io"],
  maxInstances: 3,
  timeoutSeconds: 30,
};
export const cafe = onRequest(options, handleRequest);
export async function handleRequest(req, res) {
  res.set("Cache-Control", "no-store");
  // Fail closed: ordering is available only when explicitly enabled in staging.
  if (req.path === "/health" && req.method === "GET")
    return res.json({ staff: true });
  if (process.env.STAFF_ONLY !== "false") {
    if (req.path !== "/staff") return res.sendStatus(404);
  }
  if (
    req.method !== "POST" ||
    !req.is("application/json") ||
    !req.body ||
    req.rawBody.length > 16384
  )
    return res.sendStatus(400);
  const now = new Date();
  try {
    if (
      !(await verifiedApp(
        getAppCheck(),
        process.env.CAFE_WEB_APP,
        req.get("X-Firebase-AppCheck"),
      ))
    )
      return res.sendStatus(403);
    if (req.path === "/events") {
      const event = eventRecord(req.body, now);
      await limit(db, "analytics:" + req.ip, 300, now);
      await getFirestore().collection("customerEvents").add(event);
      return res.status(204).end();
    }
    if (req.path === "/orders") {
      await limit(db, "ip:" + req.ip, 60, now);
      await limit(db, "customer:" + req.body.phone, 8, now);
      return res.json(await submit(db, req.body, await menu(), now));
    }
    if (req.path !== "/staff") return res.sendStatus(404);
    const user = await getAuth().verifyIdToken(
      (req.get("Authorization") || "").replace(/^Bearer /, ""),
      true,
    );
    if (
      !user.email_verified ||
      !user.email ||
      !(user.auth_time >= Date.now() / 1000 - 43200)
    )
      return res.sendStatus(403);
    if (req.body.action === "finishSetup") {
      await limit(db, "setup:" + user.uid, 8, now);
      return res.json(
        await finishSetup(db, getAuth(), user, req.body.password, now),
      );
    }
    if (req.body.action === "access") {
      await limit(db, "access:" + user.uid, 20, now);
      return res.json(await requestAccess(db, user, now));
    }
    const staff = (await db.doc("staff/" + user.uid).get()).data();
    if (
      !permitted(user, staff) ||
      (staff.role === "admin" && !user.firebase?.sign_in_second_factor)
    )
      return res.sendStatus(403);
    if (req.body.action === "alerts") {
      const token = req.body.token;
      if (
        token !== null &&
        (typeof token !== "string" || token.length < 32 || token.length > 4096)
      )
        return res.sendStatus(400);
      await db
        .doc("staff/" + user.uid)
        .update({ alert: token ? { token, since: user.auth_time } : null });
      return res.json({ ok: true });
    }
    if (
      [
        "createWithPassword",
        "addStaff",
        "resetPassword",
        "history",
        "delete",
        "team",
        "approve",
        "pause",
        "suspend",
        "resume",
      ].includes(req.body.action)
    ) {
      if (!teamActor(user, staff)) return res.sendStatus(403);
      const b = req.body;
      if (
        ["createWithPassword", "addStaff", "resetPassword"].includes(b.action)
      )
        await limit(db, "invite:" + user.uid, 30, now);
      if (["createWithPassword", "addStaff"].includes(b.action))
        return res.json(await invite(db, getAuth(), user, b, now));
      const { revoke, ...result } = await manage(db, user, b, now);
      if (revoke) {
        // Only identities provisioned by this service have managed=true.
        try {
          await getAuth().revokeRefreshTokens(b.uid);
        } catch {
          return res.json({ ...result, revocationPending: true });
        }
      }
      return res.json(result);
    }
    return res.json(
      await staffOperation(
        db,
        { uid: user.uid, role: staff.role },
        req.body,
        now,
      ),
    );
  } catch (err) {
    const status =
      err.code === 6
        ? 409
        : err.message === "Too many requests"
          ? 429
          : err.code?.toString().startsWith("auth/")
            ? 403
            : 400;
    res.status(status).json({
      error:
        err.message === "Review updated prices"
          ? "Refresh menu to review prices"
          : "Request declined. Check details and permissions.",
    });
  }
}

// Separate trigger so delivery failures never block a sale.
export const ticketAlert = onDocumentWritten(
  {
    database: "cafe-orders",
    document: "orders/{order}",
    region: "asia-south2",
    maxInstances: 2,
  },
  async (event) => {
    const status = event.data?.after.data()?.status;
    if (
      !["pending", "accepted", "review", "ready"].includes(status) ||
      event.data.before.data()?.status === status
    )
      return;
    if (Date.now() - Date.parse(event.time) > 120000) return;
    const members = await db
      .collection("staff")
      .where("active", "==", true)
      .get();
    const tokens = recipients(
      members.docs.map((d) => d.data()),
      status,
      Date.now(),
    );
    if (tokens.length)
      await getMessaging().sendEachForMulticast({
        tokens,
        data: { kind: "ticket" },
        webpush: { headers: { TTL: "60", Urgency: "high" } },
      });
  },
);
