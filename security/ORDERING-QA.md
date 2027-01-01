# Isolated ordering QA

The checked-in endpoint stays empty. PhonePe and pay in person still hand off to WhatsApp.
Never enable the receiver on Pages. The optional receiver needs a same-origin
/orders proxy in isolated staging and the correct staging Firebase web config.
The current staff Firebase config points at the restaurant. Only the browser
test substitutes a synthetic module. Keep STAFF_ONLY enabled outside tests.

## Reproduce

Use Node 22 or 24, Python with Playwright and Chromium, and Java 21.
Run npm ci --ignore-scripts in staff-service. From the repo root start
Firestore emulator 1.19.8 in a fresh terminal for each port.

    java -jar /path/to/firestore.jar --host 127.0.0.1 --port 8899 --project_id demo-cafe --rules staff-service/firestore.rules
    java -jar /path/to/firestore.jar --host 127.0.0.1 --port 8898

Use disposable empty emulators only. Stop them when done. Set CHROMIUM_PATH
if Chromium is outside /usr/bin/chromium.

    (cd staff-service && FIRESTORE_EMULATOR_HOST=127.0.0.1:8899 node --test --test-concurrency=1 *.test.mjs)
    python3 tests/order.py
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8899 python3 tests/order.py
    python3 tests/staff.py
    python3 tests/release_readiness.py
    python3 tests/public_menu.py
    node tests/menu-resilience.cjs

## Evidence and remaining gates

- Passed normal checkout at three widths, UPI pending verification and WhatsApp interception.
- Passed pickup browser submission with synthetic 503 then explicit retry.
  Playwright forwards the retry body to handleRequest in-process. Duplicate
  submission returns the same receipt from cafe-orders. Cook sees and accepts
  it. Display cannot accept. Missing App Check, unknown staff and owner without
  MFA fail. Signed-in owner access succeeds with synthetic second factor.
- Auth and App Check verification, sheet and FCM are fixtures. A manual trigger
  emits a generic alert, skips unchanged status and respects token removal.
  This does not prove duplicate event suppression or delivery to a device.
- Pending owner read-only review and staging approval per CANDIDATE-DEC26.md.
  Test actual sign-in, native App Check allowlist, MFA, push registration,
  foreground/background delivery and logout on devices. Verify legacy TV.
  The preview APK still uses sample data. No live payments or orders tested.
  The service does not reconcile UPI references from web checkout.
