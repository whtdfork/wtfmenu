# Staging integration

## What runs

The default Android, iOS and desktop hosts select the isolated Preview. They do
not instantiate the staging repository. The shared staging entry point is
`CrewApp(staging = login)`. It uses the real email/password form, never the
fixture buttons. A StagingLogin with null configuration rejects sign-in before
calling an SDK. No production URL, credential, service account, web attestation
or deploy action is bundled.

StagingLogin takes a **trusted build-time** Staging instance, NativeAuth,
Attestation, Exchange and a Unix-seconds clock. Never accept a project, URL,
app ID or staff enablement from a user or deep link. The synthetic tests use
demo-crew-staging exclusively behind a loopback interceptor. Never reuse that
test registration. The suffix check is an extra guard. Only an owner-reviewed
project and registration may be injected. No registrations have been authorized.

* Project ID must end in -staging. Native app ID and project must match the
  SDK. The account, original auth_time and MFA status are bound for one login.
  Each operation reacquires the SDK ID token, forcing refresh inside 60 seconds
  of expiry. It independently requests an App Check token with SDK refresh.
  Missing credentials, changed identity, failed verification, revoked access
  (401/403), a changed board role or 12-hour expiry stop access. No silent
  reauthentication. The SDK owns session persistence and sign-out.
* Staff is disabled by default. Only after the staging server accepts the exact
  approved native registrations should staffEnabled be set. The client derives
  the asia-south1 cafe function URL and sends only /staff. access may create a
  pending staff record. The existing service must verify App Check, revoked ID
  tokens, email, age, account status, role, owner MFA and operation permissions
  against cafe-orders. No direct access to that database was added.
* Website reads use Firestore v1 on (default), a Firebase user bearer token and
  App Check. A protected customerEvents list request projects only eventType
  on one record before reading public settings. It does not collect analytics.
  Staging displays activity unavailable. menuEditor must still be enforced by
  deployed rules and App Check must be enforced on the target services.
  Successful reads cannot substitute for server authorization on writes.
* The first moment document is selected as in the browser. Documents.kt and
  FirestoreSite.kt encode the site's settings, page order, social subfields,
  arrays, numbers and booleans. Each commit uses an update mask, an updateTime
  precondition (exists=false for creation) and REQUEST_TIME for lastUpdated
  on settings. Each write consumes its snapshot even if the response is lost.
  A refresh is mandatory before another edit. A missing or unsupported document
  shape can block editing. Stored media URLs are supported. No Storage writes.
* OkExchange uses OkHttp 4.12.0, one-shot request bodies, a 12-second timeout,
  no redirect, automatic connection replay, disk cache, logging or queue.
  A lost response may mean a change applied. Refresh and inspect the result.
  Never automatically retry. A manual refresh cannot reconcile external
  payments on its own. Use synthetic orders only.

## Native work remaining

1. Follow the [candidate gates](../security/CANDIDATE-DEC26.md). Verify isolated
   staging registration, Firestore and Storage rules, App Check enforcement,
   staff function readiness and runtime identity. The current web-only verifier
   cannot accept native tokens. Do not weaken or bypass it.
2. On a licensed Android SDK with API 35, run
   `./gradlew -Pandroid -PcompileStagingProviders=true :android:assembleDebug`
   from mobile. This compiles the optional Kotlin provider source only. It
   does not switch the launcher. Firebase Android BoM 33.12.0, firebase-auth,
   firebase-appcheck-playintegrity and coroutines-play-services 1.10.1 are
   conditional dependencies. In a future separate staging host, initialize
   the approved FirebaseApp and install Play Integrity before Auth use.
   Add INTERNET only in that host. Bind androidStagingLogin(stage, app) once
   per host and pass the result to CrewApp. Verify app attestation on device.
3. On macOS, use a separate staging Xcode target with the Firebase Apple SDK
   via SwiftPM (proposed pin 11.12.0, FirebaseAuth, FirebaseCore and
   FirebaseAppCheck). ios/FirebaseProviders.swift is excluded from CrewPreview
   and guarded by CREW_STAGING. Install an App Attest factory before Firebase
   configuration. The SDK calls are prepared. The Swift-to-Kotlin async bridge,
   foreground/session handling, Apple one-shot Exchange and launcher composition
   still require Xcode implementation and testing. Do not enable a default
   redirecting or retrying URLSession for mutations.
4. Both hosts need MFA challenge/enrollment UX, account verification, secure
   lifecycle checks, denial and real attestation tests. An MFA challenge currently
   fails closed. Never issue test accounts, enable a staging variant or access
   a real project during local tests.

## Reproduce the local evidence

Run `./gradlew desktopTest --rerun-tasks` from mobile. StagingTest uses synthetic
SDK providers. Its OkHttp application interceptor routes every request to a
local ephemeral HTTP server before DNS. It checks original URLs, headers,
payloads, denied editor reads, stale and revoked writes, role changes,
expiry, token refresh, invalid configuration, a 307 and a retryable 503, and
the Compose email/password entry flow. These tests exercise client behavior.
They cannot establish Firebase rules, MFA or hardware attestation correctness.

## Official references

* [REST user authorization](https://docs.cloud.google.com/firestore/native/docs/use-rest-api)
  and [conditional writes](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/Write)
* [Android token metadata](https://firebase.google.com/docs/reference/android/com/google/firebase/auth/GetTokenResult),
  [Play Integrity](https://firebase.google.com/docs/app-check/android/play-integrity-provider)
  and [custom backend headers](https://firebase.google.com/docs/app-check/android/custom-resource)
* [Apple token refresh](https://firebase.google.com/docs/reference/swift/firebaseauth/api/reference/Classes/User),
  [App Attest](https://firebase.google.com/docs/app-check/ios/app-attest-provider)
  and [custom backend tokens](https://firebase.google.com/docs/app-check/ios/custom-resource)
