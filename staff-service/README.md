# Cafe staff service prototype

Run `node --test staff-service/orders.test.mjs` from the repository root.
The unit tests use an in-memory adapter. No cloud connection or credentials required.
The server module is not a public HTTP handler. Do not serve it as a client script.

## Before staging

- Use the Firebase Emulator Suite and a separate test project with synthetic records. Export the existing production Firestore and Storage rules for review. Do not replace existing menu permissions blindly.
- Use runAtomic(db, tx => place(tx, input, products, now)) for order creation. Accept only server-approved products, availability, recipes and timestamps. Require a stable persisted request UUID across retries. Never authorize order access using a display number. Bind retries and private receipt access to the placing session.
- For staff actions verify Firebase ID tokens, revocation and active staff roles on the server. Never accept role or actor from request data. Admin SDK bypasses rules. Deny direct client writes and isolate kitchen reads from contacts, receipts, and payments. Treat notes as plain text and prohibit personal data in kitchen instructions.
- Require App Check, quotas, rate limits and order acceptance before cooking. Verify negative cases and concurrent requests with emulators before release. Secure staff MFA and restrict deployment to a reviewed workflow using short-lived credentials.
- Business day currently starts at midnight in Asia/Kolkata. Quantities use integer base units, prices use paise. Snapshot recipes per order. Record wastage, voids, refunds and returns as separate audited adjustments. Never restock a prepared cancellation automatically.
- Add a print queue with unique jobs, marked reprints, and a projected kitchen feed. Trigger notifications after commit with deduplication. Reconcile each payment against merchant history or actual cash. Use an owner-only daily close. Keep promotions off until consent and withdrawal flows are in place.
- Live checkout continues to use WhatsApp. Before switching it over, add saved-order WhatsApp sharing, verify durable retries, test printer and TV, and review privacy, backup and recovery. No payment gateway or automatic verification.
