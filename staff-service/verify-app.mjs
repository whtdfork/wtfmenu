// Restrict the API to the registered web app, even within the same project.
export async function verifiedApp(check, expectedId, token) {
  if (!expectedId || typeof token !== "string" || !token.trim()) return false;
  try {
    return (await check.verifyToken(token)).appId === expectedId;
  } catch {
    return false;
  }
}
