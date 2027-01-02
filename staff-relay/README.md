# Private staff API relay proposal

Undeployed. GitHub Pages cannot generate a Cloud Run service identity.
No active Hosting rewrite or approved gateway was found. The existing
staff-only function stays private. This design does not enable customer
ordering or analytics writes.

## Change requiring approval

Create one HTTPS Cloud Run service wdf-staff-relay in asia-south1 in
whtdfork-df24a with a dedicated runtime service account. Only that identity
needs roles/run.invoker on the specific Cloud Run service wdf-cafe-stage.
Grant no project roles, database access, Auth admin or service account keys.
The relay must be internet reachable, including unauthenticated CORS preflight.
Use request billing, zero minimum instances, maximum one, concurrency 8,
512 MiB, 1 CPU, 15-second timeout. Public traffic including rejected requests,
builds, image storage, logs and egress may cost money. Limits do not cap spend.
No new billing plan or additional product is proposed. Review existing build
identity and source-deploy permissions before proceeding. Deploy only the
four files selected by .gcloudignore from this directory.

Origin checks only limit browsers. Only POST /staff accepts JSON.
The relay verifies the web App Check token and Firebase ID token. The
backend still checks App Check, revoked credentials, current membership,
first-login requirements, role and owner MFA. The Cloud Run identity token
is sent in X-Serverless-Authorization. Authorization carries only Firebase.
Never log headers, passwords, request bodies or responses. No automatic retry.
Do not use a secret in GitHub Pages or pass service tokens to the browser.

## Validation before cutover

Run npm ci --ignore-scripts and npm test with Node 22. Recheck the target
service URL and project IDs. Verify that private health still denies anonymous
requests. Through the new URL test preflight, bad tokens, verified owner
access and deactivated accounts. Real reCAPTCHA Enterprise attestation must
pass on the registered whtdfork.github.io site. A failed attestation must
stop rollout. Do not lower the threshold or disable protection.

Only after validation change staffEndpoint in order/settings.js to the
relay HTTPS URL plus /staff. Keep checkout endpoint empty, PhonePe and
WhatsApp intact. Never use production accounts for synthetic tests.
Review default Firestore and Storage isolation before creating employees.
Do not enable customer writes on this backend as part of this change.

## Rollback

Remove the relay account's service-specific invoker binding to cut access.
Revert the website endpoint commit. Disable public relay invocation and
remove the new service and its dedicated identity after confirming no other
dependencies. Leave the private function, its IAM grants and data intact.
