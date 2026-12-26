import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("configured public key imports and the worker only displays ticket reminders", async () => {
  const source = readFileSync("../order/settings.js", "utf8");
  const { settings } = await import(
    "data:text/javascript," + encodeURIComponent(source)
  );
  const bytes = Buffer.from(settings.vapidKey, "base64url");
  assert.equal(bytes.length, 65);
  await crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const handlers = {},
    shown = [];
  runInNewContext(readFileSync("../staff/sw.js", "utf8"), {
    self: {
      addEventListener: (type, fn) => (handlers[type] = fn),
      registration: {
        showNotification: (title, options) => shown.push([title, options]),
      },
    },
  });
  for (const kind of ["unrelated", "ticket"])
    handlers.push({
      data: { json: () => ({ data: { kind, phone: "private" } }) },
      waitUntil() {},
    });
  assert.equal(shown.length, 1);
  assert.match(shown[0][0], /Check tickets/);
  assert(!JSON.stringify(shown).includes("private"));
});
