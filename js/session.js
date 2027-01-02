// Navigation only. Staff requests always require server authorization.
export async function studioSession(user) {
  if (!user?.emailVerified) return false;
  const { claims } = await user.getIdTokenResult(true);
  return (
    claims.email_verified === true &&
    (claims.wdfStudio === true || claims.menuEditor === true)
  );
}
