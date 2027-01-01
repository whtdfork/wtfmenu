// Invoked only by tests/order.py. Never send external requests or notifications.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { getAppCheck } from "firebase-admin/app-check";
import { getMessaging } from "firebase-admin/messaging";
import { sheet } from "./catalog.mjs";

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8899");
Object.assign(process.env, {
  GCLOUD_PROJECT: "demo-cafe", FIREBASE_CONFIG: '{"projectId":"demo-cafe"}',
  STAFF_ONLY: "false", CAFE_WEB_APP: "fixture",
});
const { handleRequest, ticketAlert } = await import("./index.mjs");
const db = getFirestore("cafe-orders");
assert.equal(db.projectId, "demo-cafe");
const body = JSON.parse(readFileSync(0, "utf8"));
const id = body.requestId;
globalThis.fetch = async url => {
  assert.equal(url, sheet);
  return new Response(readFileSync("order/menu.csv"));
};
getAppCheck().verifyToken = async appId => ({ appId });
getAuth().verifyIdToken = async (uid, revoked) => {
  assert.equal(revoked, true);
  return { uid, email: uid+"@example.invalid", email_verified: true,
    auth_time: Math.floor(Date.now()/1000),
    firebase: uid === "owner" ? {sign_in_second_factor:"phone"} : {} };
};
const messages = [];
getMessaging().sendEachForMulticast = async data => messages.push(data);
for (const uid of ["cook","owner","noMfa","display"]) {
  await db.doc("staff/"+uid).set({ active:true, status:"active",
    email:uid+"@example.invalid", role:uid==="noMfa"?"owner":uid });
}
async function call(uid, payload, expected=200, token="fixture") {
  let status = 200, result;
  await handleRequest({
    method:"POST", path:uid?"/staff":"/orders", ip:"127.0.0.1",
    is:type=>type==="application/json", body:payload, rawBody:JSON.stringify(payload),
    get:key=>key==="Authorization"?"Bearer "+uid:token,
  }, {
    set(){}, status(code){status=code;return this;},
    sendStatus(code){status=code;}, json(data){result=data;},
  });
  assert.equal(status,expected,JSON.stringify(result));
  return result;
}
const board = {action:"board"};
await call("",body,403,"");
await call("unknown",board,403);
await call("noMfa",board,403);
assert.equal((await call("owner",{action:"access"})).role,"owner");
await call("cook",{action:"alerts",token:"x".repeat(40)});
const receipt = await call("",body);
assert.deepEqual(await call("",body),receipt);
const ticket = async () => (await call("cook",board)).orders.filter(o=>o.id===id);
assert.deepEqual((await ticket()).map(o=>o.orderId),[receipt.orderId]);
const after = await db.doc("orders/"+id).get();
const notify = before => ticketAlert.run({time:new Date().toISOString(),data:{before,after}});
await notify({data:()=>undefined});
await notify(after);
assert.deepEqual(messages.map(m=>m.data),[{kind:"ticket"}]);
await call("display",{action:"accept",id},400);
await call("cook",{action:"accept",id});
assert.equal((await ticket())[0].status,"accepted");
await call("cook",{action:"alerts",token:null});
await notify({data:()=>undefined});
assert.equal(messages.length,1);
console.log(JSON.stringify(receipt));
await db.terminate();
