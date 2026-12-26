#!/usr/bin/env bash
# Run in the owner's Google Cloud Shell. Customer checkout remains on WhatsApp.
set -Eeuo pipefail
umask 077
project=whtdfork-df24a
name=wdf-staff
account=$name@$project.iam.gserviceaccount.com
cloud(){ gcloud "$@" --project="$project" --quiet; }
stage=preflight
trap 'echo "STOPPED during $stage. Check the error above. WhatsApp checkout unchanged."' ERR
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git archive "${1:?revision required}" | tar -x -C "$work"
cd "$work"
[[ $(cloud projects describe "$project" --format='value(projectNumber)') == 500624538156 ]]
[[ $(cloud firestore databases describe --database=cafe-orders --format='value(locationId)') == asia-south2 ]]
[[ $(cloud functions describe ticketAlert --gen2 --region=asia-south2 --format='value(state)') == ACTIVE ]]
key=$(python3 security/read-site-key.py)
grep -Fq "appCheckKey: \"$key\"" order/settings.js
stage=tests
(
 cd staff-service
 npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
 node --test orders.test.mjs verify-app.test.mjs alerts.test.mjs push.test.mjs
 node -e "import('./index.mjs').then(m=>{if(typeof m.cafe!=='function')process.exit(1)})"
)
stage="rules backup"
python3 security/backup-rules.py
stage="owner setup"
GOOGLE_CLOUD_PROJECT="$project" GOOGLE_CLOUD_QUOTA_PROJECT="$project" node staff-service/bootstrap.mjs
stage="restricted service identity"
if ! cloud iam service-accounts describe "$account" >/dev/null 2>&1; then
 cloud iam service-accounts create "$name" --display-name='Wht d Fork staff API'
 sleep 12
fi
binding(){ gcloud projects add-iam-policy-binding "$project" --quiet --member="serviceAccount:$account" --role="$1" --condition="$2" >/dev/null; }
binding roles/datastore.user "expression=resource.name=='projects/$project/databases/cafe-orders',title=CafeOrdersOnly"
if ! cloud iam roles describe WdfStaffAuthRead >/dev/null 2>&1; then
 cloud iam roles create WdfStaffAuthRead --title="Staff session verification" --permissions=firebaseauth.users.get --stage=GA
fi
binding "projects/$project/roles/WdfStaffAuthRead" None
stage="private build"
mkdir source
for file in index.mjs alerts.mjs access.mjs orders.mjs service.mjs event.mjs catalog.mjs verify-app.mjs firestore.mjs package.json package-lock.json; do
 cp "staff-service/$file" source/
done
cloud functions deploy "$name" --gen2 --region=asia-south1 --runtime=nodejs22 \
 --source=source --entry-point=cafe --trigger-http --no-allow-unauthenticated \
 --service-account="$account" --max-instances=3 --min-instances=0 \
 --set-env-vars="STAFF_ONLY=true,CAFE_WEB_APP=1:500624538156:web:2e4ede073414149fb02f89" --format='value(state)'
stage="database and storage protection"
npx --yes firebase-tools@latest deploy --only firestore:rules,storage --config firebase.release.json --project "$project" --non-interactive
stage="staff access"
cloud run services add-iam-policy-binding "$name" --region=asia-south1 --member=allUsers --role=roles/run.invoker >/dev/null
base="https://asia-south1-$project.cloudfunctions.net/$name"
for i in {1..15}; do
 if curl -fsS --max-time 12 "$base/health" | grep -q '"staff":true'; then break; fi
 sleep 4
done
curl -fsS "$base/health" | grep -q '"staff":true'
[[ $(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{"action":"board"}' "$base/staff") == 403 ]]
[[ $(curl -s -o /dev/null -w '%{http_code}' "$base/orders") == 404 ]]
echo "Staff API ready. Anonymous tickets blocked. Checkout unchanged. https://whtdfork.github.io/wtfmenu/staff/index.html?owner"
