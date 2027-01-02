import { createServer } from "node:http";

const origin = "https://whtdfork.github.io";
export const audience = "https://wdf-cafe-stage-o4xrzcz6hq-el.a.run.app";
const appId = "1:500624538156:web:2e4ede073414149fb02f89";
const actions = new Set(
  "access finishSetup alerts createWithPassword addStaff resetPassword history delete team approve pause suspend resume archive board contact report recipe count accept reject review prepare ready verify decline complete restore cancel".split(
    " ",
  ),
);

export function relay({ verifyUser, verifyApp, identity, send = fetch }) {
  return createServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      const end = (status, body = "") => {
        res.writeHead(status);
        res.end(body);
      };
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Vary", "Origin");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const h = req.headers;
      if (req.url !== "/staff") return end(404);
      if (h.origin !== origin) return end(403);
      res.setHeader("Access-Control-Allow-Origin", origin);
      if (req.method === "OPTIONS") {
        if (h["access-control-request-method"] !== "POST") return end(405);
        res.setHeader("Access-Control-Allow-Methods", "POST");
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Authorization, Content-Type, X-Firebase-AppCheck",
        );
        return end(204);
      }
      if (req.method !== "POST") return end(405);
      if (
        h["content-type"]?.split(";")[0].trim() !== "application/json" ||
        h["content-encoding"]
      )
        return end(415);
      if (Number(h["content-length"]) > 16384) return end(413);
      const check = h["x-firebase-appcheck"];
      const token = h.authorization?.match(/^Bearer ([^\s,]+)$/)?.[1];
      if (!token || !check) return end(401);
      let payload;
      try {
        let size = 0;
        const parts = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 16384) return end(413);
          parts.push(chunk);
        }
        payload = JSON.parse(Buffer.concat(parts).toString());
        if (!actions.has(payload?.action)) return end(400);
      } catch {
        return end(400);
      }
      try {
        const app = await verifyApp(check);
        if (app.appId !== appId) return end(403);
        const user = await verifyUser(token);
        if (
          !user.uid ||
          user.email_verified !== true ||
          !(user.auth_time >= Date.now() / 1000 - 43200)
        )
          return end(403);
      } catch {
        return end(403);
      }
      // The private service independently verifies revocation, MFA, membership,
      // first-login state and action authorization. Never forward caller IAM headers.
      try {
        const iam = await identity();
        if (!iam) return end(503);
        const result = await send(audience + "/staff", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(9500),
          headers: {
            "X-Serverless-Authorization": "Bearer " + iam,
            Authorization: "Bearer " + token,
            "X-Firebase-AppCheck": check,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
        if (!result.ok)
          return end(
            [400, 401, 403, 409, 429].includes(result.status)
              ? result.status
              : 502,
          );
        const body = JSON.stringify(await result.json());
        res.setHeader("Content-Type", "application/json");
        return end(200, body);
      } catch {
        return end(502);
      }
    },
  );
}
