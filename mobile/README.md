# Wht D Fork Crew

**Default hosts run the local development preview.** Android, iOS and the JVM test host share
`CrewApp`. Every preview sign-in uses an explicit sample identity. Both fields start empty. No live connection, production configuration, persistent session or queued writes.
Closing the process resets data. Android activity recreation can also reset it.
The launcher uses an in-memory fixture. Use synthetic input only.

A separate [authenticated staging entry point](STAGING.md) now implements
the common email/password flow, per-request SDK token acquisition, staff HTTP
and conditional default Firestore REST reads and writes. It is exercised
against loopback. No native launcher is connected to Firebase.

Based on [the Dec 26 candidate](../security/CANDIDATE-DEC26.md) at
`5746e7e2610ce95006651a1cb5dec3ff80a89496`. All changes are under mobile.

## Run

Check out `feature/crew-kmp`, enter `mobile` and set JAVA_HOME to a full JDK 21.
The wrapper uses Gradle 8.11.1. First sync needs access to Google Maven, Maven
Central, Gradle and the plugin portal.

* Linux/macOS JVM — `./gradlew desktopTest` (headless) or `./gradlew run`
  in a graphical session. Test reports appear at `build/reports/tests/desktopTest/index.html`.
* Android — use an existing licensed Android SDK with API 35, build-tools 35.0.0
  and platform-tools. Export ANDROID_HOME pointing to the SDK or set sdk.dir
  in local.properties and pass -Pandroid. Run
  `./gradlew -Pandroid :android:assembleDebug`. The APK is
  `android/build/outputs/apk/debug/android-debug.apk`. On a test emulator API 26+
  run `./gradlew -Pandroid :android:installDebug` and open Wht D Fork · Preview.
  In Android Studio open mobile with ANDROID_HOME set and select android.
* iOS — on a Mac with Xcode 16, iOS 16+ simulator, XcodeGen 2.42.0 and the JDK
  available to Xcode, run `./ios/gradle21 iosSimulatorArm64Test` on Apple Silicon
  (iosX64Test on Intel), then `cd ios && xcodegen generate && open CrewPreview.xcodeproj`.
  Choose CrewPreview and a simulator, then Run. The pre-build script runs
  embedAndSignAppleFrameworkForXcode. Device signing is outside this preview.
  The Xcode project is generated locally. Edit project.yml and Crew.swift directly.

## Preview 0.2 on a tablet

Choose Staff. Type `cook@example.invalid` and `demo1234`. Never enter real credentials
in this preview. The other sample names are display, cashier, owner and pending,
each at example.invalid. Use Admin with `editor@example.invalid` and the same
practice password. No quick-entry buttons are available. The offline fixture
cannot authorize anything on Firebase. Android uses in.whtdfork.crew.preview2
so the new debug build can coexist with v0.1.

On Orders as cook, choose Enable alerts and allow notifications. Tap Simulate
order once. Wait eight seconds or press Home while the timer runs. Return
to see the sample ticket. Sign out to clear the notification and pending test.
The timer depends on a running process. iOS may suspend it while backgrounded.
If permission was denied, enable notifications in the system settings.

The role filter follows staff-service/alerts.mjs. Cook and display receive pending
tickets. Cashiers see first arrivals in accepted, review or ready status. Neither
owner nor website editor is an authorized push recipient today. The tracker
starts silently and remembers order IDs until sign-out. Completed history is
ignored. No customer information appears in notification content.

The optional staging host checks the authenticated board every 20 seconds
while alerts are enabled on Orders. A failed authorization ends the session.
Session.registerAlerts implements the existing alerts token/null request, but
no launcher registers a token. The backend has one device slot per employee
and sends only a generic ticket hint. A future native FCM receiver must refresh
the authorized board and deduplicate before displaying anything. Do not
replace a web registration without opt-in. Native token lifecycle, APNs
configuration, revoked sessions, real remote background delivery, and device
tests remain gated by staging approval. Do not treat a local alert as remote push.

Try Staff → cook → Accept → Confirm. Sign out, sign in as cashier, verify
a sample cash payment, and check Sales. Test offline hides the workspace until
Reconnect. In Admin, owner must be denied. Choose editor, change Offer, save and
check Overview. Keep the process alive across sign-outs to share demo changes.

## Source and parity

| Website source and behavior | Shared preview | Remaining work |
| --- | --- | --- |
| staff/board.js and js/login.js — email/password, registration, verification, owner TOTP enrollment/challenge, staff access, sign-out | Sample accounts, pending, status messages, independent editor/owner gates, 12-hour shift, sign-out | Native Firebase Auth, signup/verification, MFA, secure SDK session lifecycle, refresh and revocation |
| staff/board.js and staff-service/service.mjs — role-filtered board and history | Orders, kitchen prices hidden, display read-only, manual refresh, offline lock and reconnect | Activity listener, timed refresh, ticket age, foreground/wake behavior |
| staff-service/orders.mjs — order operations | Accept, request change, reject, restore/cancel, prepare, ready, decline, verify cash/UPI, paid handover, sample contact, history and KOT/slip/receipt previews | Staging validation, duplicate payment error UX, audited contact, actual KOT/slip/receipt printing |
| staff/board.js — daily report, recipes and stock | Cash/UPI payments, usage rows, count and variance, recipe units, owner only stock | Authoritative IST day, recipe snapshots/usage and counts depend on server. Fixture arithmetic omits consumption |
| staff-service/access.mjs — team management | Owner list, approve cook/cashier/display, pause/resume/suspend, revision checks | Real revocation, audit and concurrency. Demo member independent of login samples |
| staff/sw.js, alerts.mjs, board.js — reminders, push, install/update | Opt-in local alerts and simulated ticket | Remote delivery, token lifecycle, sound, update and device testing |
| js/admin.js — dashboard and customerEvents | Menu count, active moment, offer, sample opens, views, unique sessions, page and device/OS counts by period | Server queries, timezone boundaries, browser, screen size and brand detail |
| js/admin.js — settings/site_settings | Offer, address, phone, email, WhatsApp, map and three social links | Verify conditional merge and timestamp on staging |
| js/components/dynamic-menu.js — menu/dynamic_cards | Add, title, URL, reorder, remove, ten-page limit, metadata preserved | Image picker, upload, replacement, deletion and cleanup |
| js/moments.js — moments | Title, subtitle, theme, duration, image/audio/Lottie URLs, comma-separated page IDs or all pages, text preview, activate/deactivate | Verify first-moment selection, media picker, rendered preview, save while inactive. Video input exists in HTML but is absent from getAdminFormValues |
| js/components/firebase-files.js, moments-media.js, moments-media-picker.js and modal.js | URL fields only | File listing/upload/delete, copy URL, gallery/modal. Both file tools use moments/. Proposed Storage rule media types exclude JSON. Review before integration |

TV claims, public orders, customer event submission, QR, checkout and WhatsApp
flows are outside staff/editor access. No mobile controls grant those rights.

## Integration gates

1. Keep the [release checklist](../security/STAFF-RELEASE-CHECKLIST.md). The last
   recorded staff health response was 404. The planned Jan 2 owner session is
   read-only inspection of project identity, HTTP function, ticketAlert, named
   database, rules and App Check. No deployment or rule changes are implied.
2. Only after approval use an isolated staging project, registered test apps and
   synthetic identities. staff-service/verify-app.mjs checks the exact CAFE_WEB_APP
   app ID. Native attestations cannot currently pass. Resolve native app allowlisting
   with the owner before enabling network access. Never impersonate the web app.
3. Use a dedicated staging host to inject the SDK providers into StagingLogin. Never connect a sample identity to a network transport. Use Firebase
   SDK credential storage, re-fetch ID and App Check tokens, verify auth_time,
   email_verified and owner second factor, clear on logout or revocation, and
   recheck on foreground. Never log tokens, contacts or payment references.
4. StaffTransport must POST only to the approved staging cafe function /staff
   (asia-south1), with a 12-second timeout, no redirects and no automatic write
   retries. Session supplies the candidate JSON and headers. access can create
   a pending record. Server authorization runs on every operation against
   cafe-orders. Only the approved activity signal may be read directly.
   ticketAlert is separately configured in asia-south2.
5. Website must use the default database. Require verified menuEditor=true,
   enforced App Check and a protected server-only read such as customerEvents
   before displaying admin. Enforce authorization on every write via reviewed
   deployed Firestore and Storage rules. Public settings reads prove nothing.
   security/default.firestore.rules and staff-service/storage.proposed.rules are
   drafts. The current website auth redirect alone does not prove enforcement.
   Documents.kt maps merge fields. Stamp lastUpdated server-side, use actual
   moment IDs, and preserve existing asset metadata. Never infer editor from owner.
6. Run native denial, expiry, reconnect and stale-write tests on both targets,
   then staging write/readback in the web UI, protected media tests, print,
   notification and legacy TV regression checks. Keep production disconnected.

## Preview 0.2 verification

The [API 34 emulator job](https://github.com/whtdfork/wtfmenu/actions/runs/52281295809/job/161681978648)
at application revision 553d4ae compiled the optional Android provider source,
assembled the APK, checked the signature and drove the launcher. It typed the
sample credentials, granted notification permission, verified a silent baseline,
simulated an order, pressed Home, observed an Android notification and confirmed
logout removed it. The Gradle desktop tests also passed, including rejection
of a wrong sample password and role and duplicate coverage.
The [iOS job](https://github.com/whtdfork/wtfmenu/actions/runs/52278923307/job/161674029699)
passed simulator tests and unsigned compilation. The first post-launch process
check failed. Local notification delivery has not been verified on iOS.
Live authentication and remote push were not exercised.

## Native QA for 0.1

[Preview run 52158060095](https://github.com/whtdfork/wtfmenu/actions/runs/52158060095)
tested 3c3eec5. The shared Android compilation ran, but the launcher rejected Java
8 versus Kotlin 21 targets. Both launcher targets now request JVM 17.
On macOS JAVA_HOME was empty and Gradle failed with 25.0.5.1. The simulator
test command and Xcode build phase now use ios/gradle21 to require a registered
JDK 21. Regenerate the Xcode project after pulling. Both fixes were verified at deb367953423031bd3a22a1c3ebe3f0b0a1e91ab.

* [Android](https://github.com/whtdfork/wtfmenu/actions/runs/52159665647/job/161289397829)
  assembled the debug APK with staging provider compilation enabled. API 34
  launched the isolated Preview and UI Automator found "Start your shift".
* [iOS](https://github.com/whtdfork/wtfmenu/actions/runs/52158699529/job/161286296409)
  passed iosSimulatorArm64Test and the unsigned Xcode build. The simulator
  launched CrewPreview and the same PID remained live after five seconds.
  Screen contents were not asserted on iOS.
* Both jobs verified JDK 21. No device signing, live Firebase or real accounts.
  The iOS staging provider was excluded.

## Verification on Linux

* Gradle 8.11.1, Corretto 21.0.13.1, Kotlin 2.1.20, Compose 1.8.0.
  desktopTest passed 18 tests. Eight exercise staging through loopback HTTP, including the Compose login form. Seven cover contracts, role boundaries,
  offline recovery, session lifetime, revision and editor writes. One drives
  Session over loopback HTTP using a test-only JVM transport. Two drive CrewApp
  through Compose semantics, including owner team controls and offer editing.
* Node 24.24.0 (production targets Node 22). From staff-service after npm ci,
  `node --test orders.test.mjs access.test.mjs verify-app.test.mjs alerts.test.mjs push.test.mjs`
  passed eight tests. One Firestore emulator access test skipped.
  From repository root, `python3 tests/release_readiness.py` passed six synthetic checks.
* Android Gradle configuration reached the SDK lookup. No licensed Android SDK
  in this environment, so no APK or Android runtime verification. No macOS,
  Xcode, live Firebase, real attestation, staging accounts or device tests.
