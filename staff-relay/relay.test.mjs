import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { relay, audience } from "./relay.mjs";

async function fixture(t) {
  const calls = [];
  const server = relay({
    verifyApp: async (token) => ({
      appId:
        token === "app" ? "1:500624538156:web:2e4ede073414149fb02f89" : "other",
    }),
    verifyUser: async (token) => {
      if (token === "invalid") throw Error();
      return {
        uid: "synthetic",
        email_verified: token !== "unverified",
        auth_time: token === "expired" ? 0 : Date.now() / 1000,
      };
    },
    identity: async () => "service",
    send: async (url, request) => {
      calls.push({ url, request });
      const { action } = JSON.parse(request.body);
      if (action === "pause") throw Error("unavailable");
      if (action === "team")
        return new Response("private details", { status: 403 });
      return Response.json({ status: "active" });
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const post = ({
    path = "/staff",
    method = "POST",
    headers = {},
    body = { action: "access" },
  } = {}) =>
    fetch("http://127.0.0.1:" + server.address().port + path, {
      method,
      headers: {
        origin: "https://whtdfork.github.io",
        authorization: "Bearer user",
        "x-firebase-appcheck": "app",
        "content-type": "application/json",
        ...headers,
      },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });
  return { post, calls };
}
test("only the website can preflight POST", async (t) => {
  const { post, calls } = await fixture(t);
  const r = await post({
    method: "OPTIONS",
    headers: { "access-control-request-method": "POST" },
  });
  assert.equal(r.status, 204);
  assert.equal(
    r.headers.get("access-control-allow-origin"),
    "https://whtdfork.github.io",
  );
  assert.equal(
    (await post({ headers: { origin: "https://other.invalid" } })).status,
    403,
  );
  assert.equal(calls.length, 0);
});
test("rejects other destinations, invalid data and unverified identities", async (t) => {
  const { post, calls } = await fixture(t);
  for (const path of ["/orders", "/events", "/health", "/staff?target=other"])
    assert.equal((await post({ path })).status, 404);
  for (const token of ["invalid", "unverified", "expired"])
    assert.equal(
      (await post({ headers: { authorization: "Bearer " + token } })).status,
      403,
    );
  for (const headers of [
    { "x-firebase-appcheck": "wrong" },
    { authorization: "" },
    { "x-firebase-appcheck": "" },
    { "content-type": "text/plain" },
  ])
    assert(!(await post({ headers })).ok);
  assert.equal((await post({ body: { action: "unexpected" } })).status, 400);
  assert.equal(
    (await post({ body: { action: "access", x: "x".repeat(17000) } })).status,
    413,
  );
  assert.equal(calls.length, 0);
});
test("fixed target, independent service credential and Firebase headers", async (t) => {
  const { post, calls } = await fixture(t);
  const r = await post({
    headers: {
      "x-serverless-authorization": "attacker",
      cookie: "discard",
      "x-forwarded-authorization": "discard",
    },
  });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(calls[0].url, audience + "/staff");
  assert.equal(calls[0].request.redirect, "error");
  assert.deepEqual(calls[0].request.headers, {
    "X-Serverless-Authorization": "Bearer service",
    Authorization: "Bearer user",
    "X-Firebase-AppCheck": "app",
    "Content-Type": "application/json",
  });
});
test("preserve denial, omit sensitive errors and never retry writes", async (t) => {
  const { post, calls } = await fixture(t);
  const r = await post({ body: { action: "team" } });
  assert.equal(r.status, 403);
  assert.equal(await r.text(), "");
  assert.equal((await post({ body: { action: "pause" } })).status, 502);
  assert.equal(calls.length, 2);
});
