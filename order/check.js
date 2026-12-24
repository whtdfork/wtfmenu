// Reuse the same App Check instance as Auth, Firestore and Storage.
export async function appHeaders() {
  const { getAppCheckToken } = await import("../js/firebase-config.js");
  return { "X-Firebase-AppCheck": await getAppCheckToken() };
}
