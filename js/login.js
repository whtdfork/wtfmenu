import { auth } from "../staff/firebase-config.js";
import * as sdk from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { studioSession } from "./session.js";
const $ = (id) => document.getElementById(id);
const form = $("loginForm"),
  button = $("loginBtn");
function message(text) {
  $("errorMessage").textContent = text;
  $("errorMessage").style.display = "block";
}
function ready() {
  button.disabled = false;
  button.textContent = "Sign in";
  $("password").value = "";
}
async function route() {
  const user = auth.currentUser;
  if (!user) {
    button.disabled = false;
    return;
  }
  if (!user.emailVerified) {
    try {
      if (
        confirm(
          "Verify your email before your first shift. Send the verification email now?",
        )
      ) {
        await sdk.sendEmailVerification(user);
        message(
          "Open the verification link, then sign in again to finish setup.",
        );
      } else message("Verify your email before signing in.");
    } finally {
      await sdk.signOut(auth);
      ready();
    }
    return;
  }
  const studio = await studioSession(user);
  if (auth.currentUser !== user) return ready();
  location.replace(studio ? "admin.html" : "../staff/index.html");
}
$("reset").onclick = async () => {
  if (!$("email").reportValidity()) return;
  try {
    await sdk.sendPasswordResetEmail(auth, $("email").value.trim());
    message(
      "If this account is eligible, check your inbox for reset instructions.",
    );
  } catch {
    message("Password reset unavailable. Try again later.");
  }
};
async function start() {
  await auth.authStateReady();
  const reason = sessionStorage.getItem("wdfLoginNotice");
  sessionStorage.removeItem("wdfLoginNotice");
  if (reason) message(reason);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "Checking access…";
    try {
      try {
        await sdk.signInWithEmailAndPassword(
          auth,
          $("email").value.trim(),
          $("password").value,
        );
      } catch (error) {
        if (error.code !== "auth/multi-factor-auth-required") throw error;
        const resolver = sdk.getMultiFactorResolver(auth, error);
        const hint = resolver.hints.find((h) => h.factorId === "totp");
        const code = hint && prompt("Enter your six-digit authenticator code");
        if (!code) throw error;
        await resolver.resolveSignIn(
          sdk.TotpMultiFactorGenerator.assertionForSignIn(
            hint.uid,
            code.trim(),
          ),
        );
      }
      await route();
    } catch (error) {
      await sdk.signOut(auth);
      message(
        error.code === "auth/too-many-requests"
          ? "Too many attempts. Please wait before retrying."
          : "Sign-in failed. Check your email, password and authenticator or try again later.",
      );
      ready();
    }
  };
  await route();
}
start().catch(() => {
  message("Could not confirm your session. Refresh to retry.");
  button.disabled = true;
});
