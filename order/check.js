import { settings } from "./settings.js";
let check;
export async function appHeaders() {
  if (!settings.appCheckKey) throw Error("Missing App Check");
  const { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } =
    await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app-check.js");
  const { auth } = await import("../js/firebase-config.js");
  check ??= initializeAppCheck(auth.app, {
    provider: new ReCaptchaEnterpriseProvider(settings.appCheckKey),
    isTokenAutoRefreshEnabled: true,
  });
  return { "X-Firebase-AppCheck": (await getToken(check)).token };
}
