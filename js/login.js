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
  if (auth.currentUser?.uid !== user.uid) return ready();
  location.replace(studio ? "admin.html" : "../staff/index.html");
}
const recovery = $("recovery"),
  statusLine = $("resetStatus");
const heading = document.querySelector(".login-header h2"),
  sub = document.querySelector(".login-header p:last-child");
const original = [heading.textContent, sub.textContent];
function mode(reset) {
  form.hidden = reset;
  recovery.hidden = !reset;
  $("password").value = "";
  $("password").type = "password";
  $("togglePasswordBtn").setAttribute("aria-label", "Show password");
  heading.textContent = reset ? "Reset your password" : original[0];
  sub.textContent = reset
    ? "Enter your work email to receive a secure reset link."
    : original[1];
  statusLine.hidden = true;
  $("errorMessage").style.display = "none";
  if (reset) {
    $("resetEmail").value = $("email").value;
    $("resetEmail").focus();
  } else {
    $("email").value = $("resetEmail").value;
    $("email").focus();
  }
}
$("reset").onclick = () => mode(true);
$("back").onclick = () => mode(false);
recovery.onsubmit = async (e) => {
  e.preventDefault();
  const send = $("sendReset");
  if (send.disabled) return;
  send.disabled = true;
  send.textContent = "Sending…";
  statusLine.hidden = true;
  try {
    await sdk.sendPasswordResetEmail(auth, $("resetEmail").value.trim(), {
      url: new URL("login.html", location.href).href,
    });
    statusLine.textContent =
      "If this email has an account, check your inbox and spam folder for the link.";
    statusLine.className = "success";
  } catch (error) {
    statusLine.className = "failure";
    statusLine.textContent =
      error.code === "auth/too-many-requests"
        ? "Too many requests. Wait a few minutes before retrying."
        : "Could not request the link. Check your connection and try again.";
  } finally {
    send.disabled = false;
    send.textContent = "Send reset link";
    statusLine.hidden = false;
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
        error.code === "auth/invalid-credential" ||
          error.code === "auth/wrong-password"
          ? "Email or password incorrect. Try again or select Forgot password."
          : error.code === "auth/network-request-failed"
            ? "Cannot reach Firebase. Check your connection."
            : error.code === "auth/too-many-requests"
              ? "Too many attempts. Please wait before retrying."
              : "Sign-in failed. Check your email, password and authenticator or try again later.",
      );
      ready();
    }
  };
  try {
    await route();
  } catch {
    await sdk.signOut(auth);
    ready();
    message("Your session expired. Please sign in again.");
  }
}
start().catch(() => {
  message("Could not confirm your session. Refresh to retry.");
  button.disabled = true;
});
