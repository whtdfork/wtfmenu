# Default database protection

An earlier inspection identified public writes on eight collections; current deployed rules are unverified. The catch-all denial does not revoke a more specific allow. Check existing documents, media links and display commands against trusted copies before relying on them. Review logs where available. Do not store order or customer information in public documents.

## Rollout

1. Save current rules and data securely. Review the audience for settings/site_settings and menu/dynamic_cards because the entire documents are public. The proposed rules allow only these public document reads and active moments. Other paths are private by default. If immediate containment is needed, publishing this policy without provisioning identities first will pause editing, TV controls and anonymous analytics ingestion. Arrange a maintenance window for the display.
2. In staging, provision verified accounts using a trusted administrator and assign narrow custom claims. menuEditor permits menu, settings and moments management plus event reads. tvController manages display data and commands. tvDisplay only reads them. Use separate identities. Confirm Android client sign-in, subscriptions, command acknowledgements and uploads before rollout. Refresh tokens after changing claims. Do not grant the display controller rights just to acknowledge commands.
3. Stage the matching website changes. Direct customerEvents writes are blocked. The optional /events API requires App Check and rate limiting on cafe-orders plus permission to create records in the default database. Grant no default database access if analytics ingestion is disabled. Menu visits still use GA when the endpoint is unconfigured. Device and referral breakdowns will no longer populate from new records.
4. App Check registration is separate from enforcement. Register the web app with reCAPTCHA Enterprise and the Android app with a provider that supports the actual TV distribution method. Initialize providers on all pages and clients that access Firebase, including the legacy admin and display. Monitor valid requests before enforcing each service. Only the new HTTPS API explicitly requires tokens in this branch.
5. The proposed default database policy is intentionally separate from firebase.staff.json. Never paste the deny-all cafe-orders rules into the default database. The Storage draft is separate too. Review compatibility before applying either.

## Test

In staff-service install dependencies using npm ci. Start an isolated Firestore emulator on 127.0.0.1 port 8898 with project demo-wdf-policy. Run node --test rules.test.mjs. The test only loads the draft into this local emulator.

## Website App Check

Run python3 security/read-site-key.py from this branch in an authorized Cloud Shell checkout. It reads the Firebase App Check registration for the web app and prints only its public site key. Place this exact value in appCheckKey in order/settings.js. Do not copy secret keys, App Check tokens or Google credentials. For the HTTPS service set CAFE_WEB_APP to the web application ID from js/firebase-config.js in the deployment environment.

The isolated staff Firebase module initializes the Enterprise provider before staff Auth, Firestore and Storage. Public and legacy admin modules remain unchanged in this candidate. Do not enable enforcement or apply draft rules to default Firestore/Storage before compatibility review. Test the public menu, homepage, menu editor, staff login and customer order flow on a registered domain. The unconfigured WhatsApp route does not call the ordering service. Protected requests stop on a missing token. Check App Check metrics for all clients including Android before enabling any enforcement. Use python tests/app_check.py for the browser SDK simulation and node --test staff-service/verify-app.test.mjs for the backend guard.
