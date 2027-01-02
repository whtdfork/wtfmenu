# Website staff access and checkout

Web-only branch feature/web-first-password starts at main feb031a. All mobile work is frozen.
The original local ZIP and its backup are separate from this checkout.
The existing WhatsApp default, PhonePe QR and public menu remain in place.
No Firebase configuration, rules, registration or live endpoint has changed.

## Flow

Sign in to Kitchen Studio and select Staff Management. Everyone starts at admin/login.html. Signed wdfStudio or menuEditor claims on a
verified account select Kitchen Studio. These are navigation hints only. Staff
access always requires a backend check. Restaurant admins receive a read-only
board and totals, without CMS edit or staff-management privileges. The owner
can open the order board from Staff Management after server approval.
Old staff bookmarks redirect signed-out users to the same sign-in form.
The old named staff session is ignored. Users sign in again after migration.
A website editor alone cannot manage employees. The staff service verifies
App Check, revocation, verified email, shift, membership and owner MFA.
Use Add employee, then approve the intended role separately. Employees set
their own password in Firebase's reset flow. A still-unverified user must
verify their email before entering the board.

Only the service creates staff membership. Public Firebase identities without
membership are restricted. A server-only employeeIds document reserves a UID
for retries before Auth creation. Only a salted scrypt verifier is retained during temporary setup, never the password. Retry a
lost response with the same employee ID and profile. A conflicting email or
changed profile requires manual review. An interrupted setup may leave an
unprivileged Auth identity or reserved ID. Do not auto-link by email.

Firebase Web Auth requests the setup/reset email after owner authorization.
The activity log records the request, not inbox delivery. If the browser closes
or delivery fails, use Resend invitation. After activation use Request password
reset. Self-service password recovery is available at staff login.
Removal is a permanent staff tombstone. It preserves audit records and does
not delete shared Auth identities. Managed accounts also have refresh tokens
revoked. A revocation warning requires operator follow-up. Protected requests
recheck access, including for legacy accounts. The normal board heartbeat is
30 seconds. A disconnected tab may retain stale information until reconnect.

## Loopback test

Use Node 22 or 24, npm ci --ignore-scripts in staff-service, Python Playwright,
CHROMIUM_PATH pointing at Chromium, Java 21 and Firebase CLI 14.22.0.
Start fresh, disposable emulators only. Never reuse a running project.
Launch the two Firestore processes in ORDERING-QA.md. In a separate temporary
folder create firebase.json containing the following and start Auth there.

    {"emulators":{"auth":{"host":"127.0.0.1","port":9099},"ui":{"enabled":false}}}
    firebase emulators:start --only auth --project demo-cafe

From repository root:

    export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
    export FIRESTORE_EMULATOR_HOST=127.0.0.1:8899
    (cd staff-service && node --test --test-concurrency=1 *.test.mjs)

Restart with empty emulators for browser tests. Keep both variables set.
Run the next commands in separate terminals from repository root.

    node tests/staff-server.mjs
    python3 tests/staff-live.py

Stop the fixture and emulators afterwards. Do not expose these ports.
The browser intercepts configuration, serves the locally installed Firebase
Web SDK and routes API requests to handleRequest via loopback Express.
Only the seeded demo owner gets a synthetic MFA claim. App Check and the
catalogue feed are fixtures. Auth password setup uses the emulator action
code. No actual inbox, WhatsApp, push delivery or money is involved.

## First login and permissions

Choose Create with temporary password, enter name, email and role, and
supply a unique 12–128 character password. Share it privately. The owner
must use a different secret per employee. There is no cross-user password
comparison. The web client derives a stable employee ID for creation retries.
The employee signs in at staff/index.html, verifies the email and signs in
again within five minutes of choosing a private password. The service rejects
the original password, revokes sessions and requires fresh sign-in.
On interrupted password replacement, wait two minutes and retry with the
current password or use reset. The setup gate survives suspension and reset.

Only an owner with MFA manages access. Admin and manager see read-only
kitchen tickets. Admin and accountant see daily totals. Accountant has no
kitchen board. These three roles cannot change tickets or retrieve contacts.
Cook, display and cashier keep their existing duties. CMS menu editing is
separate. History shows 25 summaries per page for an IST day, month or year
using the orderId index. Manager summaries exclude money. History never
includes customer contact details. No new direct database grants are needed.

Run node tests/reads.cjs for synthetic request counts. Menu browsing uses
one settings read and one menu listener at startup. Actual listener billing
depends on updates and reconnects. Dashboard event queries fell from two
at startup to zero. Each explicit request loads up to 100 events. Detailed
totals reuse the loaded rows instead of issuing four further queries.
Reload the page to refresh. This measures calls, not production billing.

## Before release

Confirm the correct staff URL, hosting proxy for /orders, CORS and App Check
in isolated staging. Pages cannot supply that proxy. Keep STAFF_ONLY enabled
and endpoint empty in production. Verify Auth templates, domains, owner TOTP,
token revocation, Firestore and Storage isolation for other applications,
notifications and legacy TV on real devices. Verify deployment targets and
rollback separately. No cost or production readiness claim is implied.

## Local evidence

16 backend tests passed with zero skipped, including a simulated lost Auth
creation reply, duplicate identity protection, access guards and rules tests.
The browser used four sessions for owner, employee and customer. The cook
received the customer ticket and prepared it without seeing the submitted UTR.
The owner saw it as unpaid and manually verified synthetic UPI before handover.
Pause produced HTTP 403 and signed the employee out on the next check. Resume,
fresh login, removal and access history passed. Separate suites passed for
checkout retries, App Check fixtures, five staff cases, menu fallback, menu
resilience and six readiness tests. Node 24, Java 21, Firestore 1.19.8,
Chromium 133. These results do not establish deployed behavior.

## Kitchen Studio

In admin/admin.html choose Overview → Staff Management. This tab uses
the CMS default Firebase Auth instance. Standalone staff keep the separate
named instance. Both share staff/team.js and the protected /staff API.
No CMS email or editor identity alone grants team access. Verify the existing
CMS email and map its exact UID only after confirming ownership. Never use
the Cloud CLI account as a substitute. Owner enrollment requires Identity
Platform TOTP and a reachable, protected service. The CMS sign-in already
handles TOTP challenges. Do not run bootstrap.mjs against a different email.

Run node tests/studio.cjs with playwright-core 1.55 and CHROMIUM_PATH.
The five synthetic cases cover unverified, restricted, enrollment, forbidden
and approved owner sessions. They do not verify live emails or owner MFA.
