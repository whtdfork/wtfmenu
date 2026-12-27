#if CREW_STAGING
import Foundation
import FirebaseCore
import FirebaseAuth
import FirebaseAppCheck
import Crew

// Excluded from CrewPreview. Bind only after installing App Attest before Firebase configuration.
// The Swift-to-Kotlin suspend bridge and one-shot Apple HTTP sender require an Xcode build.
final class FirebaseProviders {
    enum Failure: Error { case denied }
    private let auth: Auth
    private let check: AppCheck
    private let project: String

    init(app: FirebaseApp, stage: Staging) throws {
        guard app.options.projectID == stage.project,
              app.options.googleAppID == stage.nativeAppId,
              stage.nativeAppId.contains(":ios:"),
              let provider = AppCheck.appCheck(app: app) else { throw Failure.denied }
        auth = Auth.auth(app: app)
        check = provider
        project = stage.project
    }

    func signIn(email: String, password: String) async throws {
        _ = try await auth.signIn(withEmail: email, password: password)
    }

    func token(forceRefresh: Bool) async throws -> NativeToken {
        guard let user = auth.currentUser else { throw Failure.denied }
        let result = try await user.getIDTokenResult(forcingRefresh: forceRefresh)
        let claims = result.claims
        guard user.uid == auth.currentUser?.uid, claims["sub"] as? String == user.uid,
              claims["aud"] as? String == project else { throw Failure.denied }
        let firebase = claims["firebase"] as? [String:Any]
        let factor = firebase?["sign_in_second_factor"] as? String
        return NativeToken(uid: user.uid, project: project, value: result.token,
                           issuedLogin: Int64(result.authDate.timeIntervalSince1970),
                           expiry: Int64(result.expirationDate.timeIntervalSince1970),
                           verified: claims["email_verified"] as? Bool == true,
                           editor: claims["menuEditor"] as? Bool == true,
                           mfa: !(factor ?? "").isEmpty)
    }

    func attestation(forceRefresh: Bool) async throws -> String {
        let result = try await check.token(forcingRefresh: forceRefresh)
        return result.token
    }

    func signOut() throws { try auth.signOut() }
}
#endif
