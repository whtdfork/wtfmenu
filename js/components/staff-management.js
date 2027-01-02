import { auth } from "../firebase-config.js";
import { settings } from "../../order/settings.js";
import { ask as dialog, renderTeam } from "../../staff/team.js";
import * as sdk from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const $ = (id) => document.getElementById("staff-" + id);
const el = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
const active = () => document.getElementById("tab-staff-management").classList.contains("active");
let generation = 0;
let timer;
function clear() {
  generation++;
  clearInterval(timer);
  $("modal").close();
  $("title").textContent = "";
  $("members").replaceChildren();
  $("message").textContent = "";
}

async function openStaff() {
  clear();
  if (!active()) return;
  const id = generation;
  const user = auth.currentUser;
  const cards = $("members");
  const current = () => active() && id === generation && user === auth.currentUser;
  const notice = (text) => { if (current()) $("message").textContent = text; };
  const ensure = () => { if (!current()) throw Error("Session changed"); };
  const ask = (...args) => { ensure(); return dialog($, el, ...args); };
  let busy = false;
  function control(parent, label, fn) {
    const button = el("button", label);
    button.type = "button";
    button.onclick = async () => {
      if (!current() || busy) return;
      busy = button.disabled = true;
      try { await fn(); }
      catch { notice("Could not confirm this action. Refresh access before retrying."); }
      finally { busy = button.disabled = false; }
    };
    parent.append(button);
  }
  // Firebase allows a verified user to secure only their own account.
  // This never returns a staff role or renders employee controls.
  function personalAuthenticator() {
    if (!current() || !user.emailVerified) return;
      const factor = sdk.multiFactor(user);

      if (!factor.enrolledFactors.length) control(cards, "Set up authenticator", async () => {
        let secret;
        try {
          secret = await sdk.TotpMultiFactorGenerator.generateSecret(await factor.getSession());
        } catch {
          notice("Sign out, sign back in and start authenticator setup again.");
          return;
        }
        ensure();
        try {
          const answer = await ask("Enter this private key in your authenticator. Never share it. " + secret.secretKey,
            [["code","Six-digit code"]], "Link authenticator");
          ensure();
          if (!answer) return;
          if (!/^[0-9]{6}$/.test(answer.code.trim())) return notice("Start setup again and enter six digits.");
          await factor.enroll(sdk.TotpMultiFactorGenerator.assertionForEnrollment(secret,answer.code.trim()),"Kitchen Studio");
          lock("Authenticator linked. Sign out and sign back in with a fresh code.");
        } catch {
          notice("Could not link the authenticator. Sign in again and use a fresh code.");
        } finally { if (current()) $("title").textContent = ""; }
      });
  }
  function lock(text) {
    if (!current()) return;
    clear();
    $("message").textContent = text;
  }
  if (!user) return notice("Sign in to Kitchen Studio first.");
  notice("Checking owner access…");
  try {
    await user.reload();
    ensure();
    if (!user.emailVerified) {
      window.addEventListener("focus",()=>{if(current())openStaff();},{once:true});
      notice("Verify your Kitchen Studio email, then refresh access. Only restaurant owners can manage staff.");
      control(cards, "Send verification email", async () => {
        await sdk.sendEmailVerification(user);
        notice("Verification requested. Check your inbox, then refresh access.");
      });
      return;
    }
    const config = await import("../../staff/firebase-config.js");
    if (config.auth !== auth) throw Error("Mismatched Firebase session");
    await user.getIdToken(true);
    async function api(action, fields = {}) {
      ensure();
      const token = await user.getIdToken();
      const check = await config.getAppCheckToken();
      ensure();
      const endpoint = action === "access" ? settings.staffAccessEndpoint || settings.staffEndpoint : settings.staffEndpoint;
      if (!token || !check || !endpoint) throw Error("Unavailable");
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", cache: "no-store",
        headers: {Authorization: "Bearer " + token, "Content-Type": "application/json", "X-Firebase-AppCheck": check},
        body: JSON.stringify({action, ...fields}), signal: AbortSignal.timeout(12000)
      });
      if ([401,403].includes(response.status) && action !== "access") lock("Owner access unavailable. Check your session and refresh access.");
      if (!response.ok) throw Error("Unavailable");
      const result = await response.json();
      ensure();
      return result;
    }
    const access = await api("access");
    if (access.status === "enroll") {
      notice("Owner access requires an authenticator. Sign out and sign back in with a fresh code after setup.");
      personalAuthenticator();
      return;
    }
    if (access.role !== "owner" || access.status !== "active") return lock("This account does not have restaurant owner access.");
    if (!settings.staffEndpoint) return lock("Owner access verified. Employee changes are paused for security checks.");
    await renderTeam({auth, cards, control, notice, api, el, ask});
    control(cards, "Open order board", () => location.assign("../staff/index.html"));
    notice("Owner access verified.");
    timer = setInterval(async () => {
      try {
        const status = await api("access");
        if (status.role !== "owner" || status.status !== "active") throw Error();
      } catch { lock("Access check failed. Refresh access to reconnect."); }
    },60000);
  } catch {
    if (!current()) return;
    cards.replaceChildren();
    notice(user.emailVerified
      ? "Email verified. Staff service unavailable. You can still secure your own login. No need to resend verification."
      : "Verification check unavailable. Refresh access to try again.");
    personalAuthenticator();
  }
}
$("refresh").onclick = openStaff;
document.addEventListener("studio-tab", openStaff);
sdk.onAuthStateChanged(auth, () => { if (active()) openStaff(); });
window.addEventListener("offline", clear);
