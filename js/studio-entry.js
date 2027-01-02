import { auth } from "./firebase-config.js";
import { studioSession } from "./session.js";

async function openStudio() {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!(await studioSession(user)) || auth.currentUser !== user) {
    location.replace("login.html");
    return;
  }
  await import("./admin.js");
  document.body.style.visibility = "visible";
}
openStudio().catch(() => {
  const retry = document.createElement("a");
  retry.href = "login.html";
  retry.textContent = "Could not open Kitchen Studio. Return to sign in.";
  document.body.replaceChildren(retry);
  document.body.style.visibility = "visible";
});
