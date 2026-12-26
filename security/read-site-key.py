"""Run inside your signed-in Google Cloud Shell. Prints only the public site key."""
import json
import re
import subprocess
import sys
import urllib.request
from urllib.error import HTTPError

PROJECT = '500624538156'
APP = '1:500624538156:web:2e4ede073414149fb02f89'
RESOURCE = f'projects/{PROJECT}/apps/{APP}/recaptchaEnterpriseConfig'


def public_key(config):
    key = config.get('siteKey', '')
    if config.get('name') != RESOURCE or not re.fullmatch(r'6L[A-Za-z0-9_-]{38}', key):
        raise SystemExit('Check the Wht D Fork web app registration and key format.')
    return key


def main():
    token = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
    request = urllib.request.Request(
        'https://firebaseappcheck.googleapis.com/v1/' + RESOURCE,
        headers={'Authorization': 'Bearer ' + token, 'X-Goog-User-Project': 'whtdfork-df24a'},
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            print(public_key(json.load(response)))
    except HTTPError as error:
        try:
            info = json.load(error).get('error', {})
            reason = next((d['reason'] for d in info.get('details', []) if 'reason' in d), info.get('status', 'UNKNOWN'))
            message = ' '.join(info.get('message', '').split())[:300]
        except (ValueError, AttributeError, TypeError):
            reason, message = 'UNKNOWN', ''
        print(f'Firebase App Check HTTP {error.code} ({reason}) {message}', file=sys.stderr)
        raise SystemExit(43 if error.code == 403 else 1) from None


if __name__ == '__main__':
    main()
