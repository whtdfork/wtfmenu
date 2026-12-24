#!/usr/bin/env bash
# Run from a reviewed Git revision in Cloud Shell. No public traffic or production cutover.
set -Eeuo pipefail
umask 077
project=whtdfork-df24a
region=asia-south1
name=wdf-cafe-stage
account="$name@$project.iam.gserviceaccount.com"
app=1:500624538156:web:2e4ede073414149fb02f89
stage=initialization
trap 'echo "STOPPED at $stage. The live checkout was not changed." >&2' ERR
step(){ stage="$1"; printf '\n%s\n' "$stage"; }
cloud(){ gcloud "$@" --project="$project" --quiet; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
rev=${1:-HEAD}
git archive "$rev" staff-service order security/read-site-key.py js/firebase-config.js | tar -x -C "$work"
cd "$work"
step '1/5 Installing and testing'
cmp order/catalog.mjs staff-service/catalog.mjs
(
 cd staff-service
 npm ci --omit=dev --ignore-scripts --no-fund --no-audit --loglevel=error
 node --test --test-reporter=spec orders.test.mjs verify-app.test.mjs
 node -e "import('./index.mjs').then(m=>{if(typeof m.cafe!=='function')process.exit(1)})"
)
if [[ ${2:-} == --local-only ]]; then echo 'Local tests passed'; exit 0; fi
step '2/5 Checking project, database and App Check'
[[ $(gcloud config get-value project 2>/dev/null) == "$project" ]]
[[ $(cloud projects describe "$project" --format='value(projectNumber)') == 500624538156 ]]
[[ $(cloud firestore databases describe --database=cafe-orders --format='value(locationId)') == asia-south2 ]]
registration='site key matched'
if key=$(python3 security/read-site-key.py); then
 grep -Fq "appCheckKey: \"$key\"" order/settings.js || { echo "STOPPED: registered site key differs from website"; exit 1; }
else
 rc=$?
 if [[ $rc != 43 ]]; then echo "STOPPED: cannot confirm registration"; exit "$rc"; fi
 registration='App Check lookup denied (403), registration unverified'
 echo "$registration. Continuing private staging only."
fi
grep -Fq "appId: \"$app\"" js/firebase-config.js
step '3/5 Preparing an isolated service identity'
cloud services enable iam.googleapis.com
if ! cloud iam service-accounts describe "$account" >/dev/null 2>&1; then
 cloud iam service-accounts create "$name" --display-name='Wht d Fork private staging'
 sleep 10
fi
# Deliberately grant no production data permissions during the smoke test.
mkdir source
for file in index.mjs alerts.mjs access.mjs orders.mjs service.mjs event.mjs catalog.mjs verify-app.mjs firestore.mjs package.json package-lock.json; do
 cp "staff-service/$file" source/
done
step '4/5 Deploying private staging function (several minutes)'
cloud functions deploy "$name" --gen2 --region="$region" --runtime=nodejs22 \
 --source=source --entry-point=cafe --trigger-http --no-allow-unauthenticated \
 --service-account="$account" --max-instances=1 --min-instances=0 \
 --set-env-vars="CAFE_WEB_APP=$app" --format='value(state)'
step '5/5 Checking deployment and anonymous access'
[[ $(cloud functions describe "$name" --gen2 --region="$region" --format='value(state)') == ACTIVE ]]
url=$(cloud functions describe "$name" --gen2 --region="$region" --format='value(serviceConfig.uri)')
[[ "$url" == https://*.run.app ]]
status=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' "$url/staff")
[[ "$status" == 403 || "$status" == 401 ]]
echo "SUCCESS — private function active, anonymous access blocked ($status). $registration. WhatsApp unchanged."
