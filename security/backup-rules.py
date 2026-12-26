"""Save current Firebase rule sources to the owner's private Cloud Shell home."""
import json
import subprocess
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

project = 'whtdfork-df24a'
token = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
def read(name):
    request = Request('https://firebaserules.googleapis.com/v1/' + name,
                      headers={'Authorization': 'Bearer ' + token, 'X-Goog-User-Project': project})
    with urlopen(request, timeout=25) as response:
        return json.load(response)

folder = Path(tempfile.mkdtemp(prefix='wdf-rules-', dir=Path.home()))
print('Previous rules saved under', folder)
path = 'projects/' + project + '/releases'
page = read(path)
for release in page.get('releases', []):
    if release['name'].startswith(path + '/cloud.'):
        source = read(release['rulesetName'])
        name = release['name'][len(path)+1:].replace('/', '_')
        (folder / (name + '.json')).write_text(json.dumps(source, indent=2))
if page.get('nextPageToken') or not any(folder.iterdir()):
    raise SystemExit('Incomplete rule backup, stopping.')
