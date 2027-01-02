import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getAppCheck } from "firebase-admin/app-check";
import { relay, audience } from "./relay.mjs";

const app = initializeApp({ projectId: "whtdfork-df24a" });
async function identity() {
  const url = new URL(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity",
  );
  url.searchParams.set("audience", audience);
  const response = await fetch(url, {
    headers: { "Metadata-Flavor": "Google" },
    signal: AbortSignal.timeout(1500),
    redirect: "error",
  });
  if (!response.ok || response.headers.get("metadata-flavor") !== "Google")
    throw Error("Identity unavailable");
  return (await response.text()).trim();
}
relay({
  identity,
  verifyUser: (token) => getAuth(app).verifyIdToken(token),
  verifyApp: (token) => getAppCheck(app).verifyToken(token),
}).listen(Number(process.env.PORT || 8080));
