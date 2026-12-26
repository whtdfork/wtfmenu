import { settings } from "../order/settings.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

// Your actual live Firebase configuration for whtdfork-df24a
const firebaseConfig = {
  apiKey: "AIzaSyBNYb5LADZj2OzSKi5UXVRDaePh8juiXS8",
  authDomain: "whtdfork-df24a.firebaseapp.com",
  projectId: "whtdfork-df24a",
  storageBucket: "whtdfork-df24a.firebasestorage.app",
  messagingSenderId: "500624538156",
  appId: "1:500624538156:web:2e4ede073414149fb02f89",
};

// Initialize Firebase services
const app = location.pathname.includes("/staff/")
  ? initializeApp(firebaseConfig, "staff")
  : initializeApp(firebaseConfig);
// App Check must be initialized before the first Firebase service is used.
// Keep public menu reads available during the unenforced monitoring rollout.
let client;
let sdk;
if (settings.appCheckKey) {
  try {
    sdk =
      await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app-check.js");
    client = sdk.initializeAppCheck(app, {
      provider: new sdk.ReCaptchaEnterpriseProvider(settings.appCheckKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    console.warn("App Check unavailable. Protected requests are disabled.");
  }
}
export async function getAppCheckToken() {
  if (!client) throw Error("App Check is not configured");
  const { token } = await sdk.getToken(client);
  if (!token) throw Error("App Check token unavailable");
  return token;
}
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
