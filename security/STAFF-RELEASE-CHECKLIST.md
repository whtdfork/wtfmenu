# Staff release: readiness, rollback and smoke checks

**Status:** staff-only deployment is not confirmed. The customer WhatsApp path remains in use. Do not run the existing production release script as its own acceptance test.

## 1. Local checks

From the reviewed backend branch:

```sh
python3 tests/release_readiness.py
python3 tests/site_key.py
(cd staff-service && npm ci --ignore-scripts && node --test orders.test.mjs verify-app.test.mjs alerts.test.mjs push.test.mjs)
```

Run the existing browser and Firestore emulator tests listed in [staff-service README](../staff-service/README.md). They must use only synthetic data and loopback emulator services. Missing dependencies or skipped tests are not passes.

## 2. Separate staging

Use an independently created staging Firebase project, not merely a staging function in the production project. Configure its own web app, App Check registration, Auth, named database, test users, and test Storage bucket. Never reuse production customer data. Configure and test the staging project separately before any rollout.

Use the read-only utility below to verify explicit environment/project/number, active gcloud account, named database location and complete rules inventory. Supply the actual Storage release ID (from the owner's trusted Firebase Rules inventory), not a guess. It backs up all listed rulesets, including default and named Firestore and Storage, verifies the source and checksums, and detects changes during inventory. It never changes a cloud record, permission or release.

```sh
python3 security/release-readiness.py snapshot \
  --environment staging --project YOUR_STAGING_PROJECT \
  --project-number YOUR_STAGING_NUMBER --location YOUR_DATABASE_REGION \
  --storage-release YOUR_EXACT_STORAGE_RELEASE_ID \
  --output "$HOME/wdf-staging-rules-backup"
python3 security/release-readiness.py verify "$HOME/wdf-staging-rules-backup"
```

An absent/unpublished required release is a blocker. A failed snapshot has no valid manifest and must not be used; use a new private directory on retry. Do not commit backups, logs, account details or credentials. The utility is not a deployment command or release approval.

## 3. Acceptance checklist

Keep this record for staging, then repeat relevant read-only and approved checks during a maintenance window. Record date, reviewed Git SHA, environment, tester and evidence (no personal or order data).

- [ ] Public menu, media and settings load; legacy WhatsApp checkout opens correctly with a synthetic cart **without sending** a message.
- [ ] Verify existing TV display and controls with the actual Android/TV client; confirm current identities and narrow `tvController` / `tvDisplay` claims (including command acknowledgement). Do not grant display users controller rights.
- [ ] Admin owner can verify email, enroll authenticator and sign in with MFA. An unapproved new signup cannot read staff data; owner can approve a synthetic cook/cashier/display user.
- [ ] Cook sees only appropriate tickets; display is read-only; cashier cannot approve staff or alter kitchen-only state. Check suspension, expiry and revoked sessions. No anonymous access / incorrect App Check token.
- [ ] On STAGING only, synthetic order: accept → prepare → ready → verified payment → handed over. Check duplicate requests, stock usage once, history, totals and receipt printing. Never submit a production order for testing.
- [ ] Test notifications on real staff devices, foreground/background, and reconnect after offline. Verify lock/logout clears accessible ticket data and prevents actions.
- [ ] Verify existing menu editing, Storage media upload/download, TV controls and analytics continue or that their temporarily disabled behavior is approved.
- [ ] Staging security rules and IAM inspected; test identities scoped appropriately. Review backup, restore drill, billing, and failure/rollback ownership.

## 4. Production change control

Production must be explicitly selected, never inferred from the shell. Run the same read-only snapshot utility with the production project's exact ID and number, location and Storage release ID. Save and verify the manifest and filesystem permissions. Use a new directory each release. Review each existing release against the proposed policy, not only the number of successful downloads. Before changing anything, secure an approved maintenance window and an owner able to restore access.

The previous QA branch contains `release-staff.sh`; this candidate intentionally does not include it. That script provisions owner/Auth and IAM, deploys the private service, updates **both** Firestore databases plus Storage, then opens the service publicly. Its `/health` response is just a route marker, not proof of staff login, database connectivity, TV behavior or successful order operations. Do not treat it as approval to release.

Stop if preflight fails, if the owner cannot use MFA/sign in, if App Check is unverified, if the TV still depends on public writes, if rules backup is incomplete, or if real-device tests are not complete. Do not switch customer checkout away from WhatsApp until staging and production acceptance gates have passed.

## 5. Recovery plan (owner-operated)

Before rollout, assign an owner to restore existing release-to-ruleset mappings. The verified snapshot records every release label, its exact previous ruleset ID and complete JSON rules source with digest. Rehearse restore in staging first using trusted Firebase tooling, verifying the project and target release before any change. Record prior service/IAM/Auth settings separately; rules snapshots do NOT restore IAM, Auth, account changes, functions or data.

If a production check fails: halt rollout, keep WhatsApp checkout unchanged, remove public staff exposure only through the approved owner change plan, restore the previous exact affected rules releases from the saved inventory, verify their IDs and recheck menu, media, admin and TV functionality. Do not restore broad public access automatically; escalate any security/compatibility tradeoff for an explicit owner decision. Preserve evidence and review with the owner. The verifier intentionally contains no deploy or restore automation.
