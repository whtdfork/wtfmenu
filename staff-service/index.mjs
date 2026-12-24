import { manage, permitted, requestAccess } from "./access.mjs";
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
export const cafe = onRequest(options, async (req, res) => {
  res.set("Cache-Control", "no-store");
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
    if (req.body.action === "access") {
      await limit(db, "access:" + user.uid, 20, now);
      return res.json(await requestAccess(db, user, now));
    }
    const staff = (await db.doc("staff/" + user.uid).get()).data();
    if (!permitted(user, staff)) return res.sendStatus(403);
    if (
      ["team", "approve", "pause", "suspend", "resume"].includes(
        req.body.action,
      )
    ) {
      if (staff.role !== "owner") return res.sendStatus(403);
      return res.json(await manage(db, user, req.body, now));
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
});
