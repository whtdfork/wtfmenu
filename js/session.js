// Navigation only. Staff requests always require server authorization.
export async function studioSession(user) {
  if (!user?.emailVerified) return false;
  let { claims } = await user.getIdTokenResult();
  // Refresh only a restored session that predates provisioning.
  if (
    !claims.wdfStudio &&
    !claims.menuEditor &&
    claims.email_verified &&
    !claims.firebase?.sign_in_second_factor &&
    claims.iat < Date.now() / 1000 - 120
  )
    ({ claims } = await user.getIdTokenResult(true));
  return (
    claims.email_verified === true &&
    (claims.wdfStudio === true || claims.menuEditor === true)
  );
}
