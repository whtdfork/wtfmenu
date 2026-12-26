#!/usr/bin/env python3
"""Read-only release inventory and verified local backup. Never publishes rules."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import urlencode
from urllib.request import Request, urlopen

PRODUCTION_ID = "whtdfork-df24a"
PRODUCTION_NUMBER = "500624538156"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate_target(environment, project, number):
    require(environment in ("staging", "production"), "Unknown environment")
    require(re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", project), "Invalid project ID")
    require(number.isdecimal(), "Invalid project number")
    if environment == "production":
        require((project, number) == (PRODUCTION_ID, PRODUCTION_NUMBER), "Production target mismatch")
    else:
        require(project != PRODUCTION_ID and number != PRODUCTION_NUMBER, "Staging must use a separate Firebase project")


def cloud(*args):
    return subprocess.check_output(["gcloud", *args], text=True, stderr=subprocess.DEVNULL).strip()


def preflight(project, number, location, run=cloud):
    account = run("config", "get-value", "account")
    require(account and account != "(unset)", "No active gcloud account")
    active = run("auth", "list", "--filter=status:ACTIVE", "--format=value(account)")
    require(account == active, "Configured account is not the sole active account")
    require(run("config", "get-value", "project") == project, "Configured project differs from explicit target")
    require(run("projects", "describe", project, "--format=value(projectNumber)") == number, "Project number mismatch")
    require(run("firestore", "databases", "describe", "--project=" + project, "--database=cafe-orders",
                "--format=value(locationId)") == location, "Named database location mismatch")


def inventory(project, read):
    prefix = "projects/" + project + "/releases/"
    token = ""
    seen = set()
    results = {}
    while True:
        page = read(prefix.rstrip("/") + "?" + urlencode({"pageSize": 100, **({"pageToken": token} if token else {})}))
        for release in page.get("releases", []):
            name = release["name"]
            require(name.startswith(prefix), "Foreign release")
            label = name[len(prefix):]
            require(label not in results, "Duplicate release")
            ruleset = release["rulesetName"]
            require(ruleset.startswith("projects/" + project + "/rulesets/"), "Foreign ruleset")
            results[label] = ruleset
        token = page.get("nextPageToken", "")
        if not token:
            break
        require(token not in seen, "Repeated page token")
        seen.add(token)
    return results


def expected_releases(releases, storage):
    require(storage.startswith(("firebase.storage/", "cloud.storage/")), "Explicit storage release required")
    required = {"cloud.firestore", "cloud.firestore/cafe-orders", storage}
    require(required <= releases.keys(), "Missing required default, cafe-orders, or Storage rules release")
    # Back up every Firebase rules release, not only the known targets.
    return sorted(releases)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def snapshot(project, number, environment, storage, read, folder):
    start = inventory(project, read)
    labels = expected_releases(start, storage)
    entries = []
    for i, label in enumerate(labels):
        ruleset = start[label]
        data = read(ruleset)
        require(data.get("name") == ruleset, "Unexpected ruleset response")
        files = data.get("source", {}).get("files", [])
        require(files and all(isinstance(f.get("content"), str) and f.get("content") for f in files), "Missing rules source")
        filename = f"rules-{i:03d}.json"
        content = (json.dumps(data, indent=2, sort_keys=True) + "\n").encode()
        (folder / filename).write_bytes(content)
        entries.append({"release": label, "ruleset": ruleset, "file": filename, "sha256": digest(content)})
    require(inventory(project, read) == start, "Rules changed during backup; discard and retry")
    manifest = {"project": project, "projectNumber": number, "environment": environment, "storageRelease": storage, "entries": entries}
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    verify(folder)
    return len(entries)


def verify(folder):
    manifest = json.loads((folder / "manifest.json").read_text())
    validate_target(manifest["environment"], manifest["project"], manifest["projectNumber"])
    entries = manifest["entries"]
    labels = {e["release"]: e["ruleset"] for e in entries}
    require(len(labels) == len(entries), "Duplicate release in manifest")
    expected_releases(labels, manifest["storageRelease"])
    for i, e in enumerate(entries):
        require(e["file"] == f"rules-{i:03d}.json", "Unexpected backup filename")
        data = (folder / e["file"]).read_bytes()
        require(digest(data) == e["sha256"], "Backup checksum mismatch")
        record = json.loads(data)
        require(record.get("name") == e["ruleset"], "Ruleset identity mismatch")
        require(e["ruleset"].startswith("projects/" + manifest["project"] + "/rulesets/"), "Foreign ruleset in manifest")
        files = record.get("source", {}).get("files", [])
        require(files and all(isinstance(f.get("content"), str) and f.get("content") for f in files), "Missing rules source")
    return len(entries)


def api_reader(project, token):
    def read(name):
        require(name.startswith("projects/" + project + "/"), "Foreign API request")
        request = Request("https://firebaserules.googleapis.com/v1/" + name,
                          headers={"Authorization": "Bearer " + token, "X-Goog-User-Project": project})
        with urlopen(request, timeout=25) as response:
            return json.load(response)
    return read


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    check = sub.add_parser("snapshot")
    check.add_argument("--environment", choices=["staging", "production"], required=True)
    check.add_argument("--project", required=True)
    check.add_argument("--project-number", required=True)
    check.add_argument("--location", required=True)
    check.add_argument("--storage-release", required=True)
    check.add_argument("--output", type=Path, required=True)
    verify_parser = sub.add_parser("verify")
    verify_parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "verify":
            print(f"Verified {verify(args.folder)} rule backups. No cloud changes.")
            return
        validate_target(args.environment, args.project, args.project_number)
        if args.environment == "production":
            require(args.location == "asia-south2", "Production database location mismatch")
        preflight(args.project, args.project_number, args.location)
        token = cloud("auth", "print-access-token")
        require(bool(token), "No access token")
        args.output.mkdir(mode=0o700, parents=False, exist_ok=False)
        count = snapshot(args.project, args.project_number, args.environment, args.storage_release,
                         api_reader(args.project, token), args.output)
        print(f"Verified {count} rule backups in {args.output}. No cloud changes. This is not release approval.")
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        # Never print auth output or API bodies.
        parser.exit(1, f"STOP: {type(error).__name__}: {str(error) if isinstance(error, ValueError) else 'preflight or backup failed'}\n")


if __name__ == "__main__":
    main()
