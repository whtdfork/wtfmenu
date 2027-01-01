"""All checks use synthetic projects, fake gcloud and temporary local files."""
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest
from urllib.parse import parse_qs, urlparse

m = runpy.run_path("security/release-readiness.py")
PROJECT, NUMBER = "demo-cafe-qa", "123456789"
STORAGE = "firebase.storage/demo-cafe-qa.appspot.com"
LABELS = ["cloud.firestore", "cloud.firestore/cafe-orders", STORAGE, "other-service"]
RELEASES = {label: f"projects/{PROJECT}/rulesets/r{i}" for i, label in enumerate(LABELS)}


class Reader:
    def __init__(self):
        self.releases = RELEASES.copy()
        self.calls = 0
        self.change = False
        self.empty = False
        self.repeat = False

    def __call__(self, name):
        if "/releases?" in name:
            self.calls += 1
            if self.change and self.calls == 3:
                self.releases["cloud.firestore"] += "-changed"
            second = "pageToken" in parse_qs(urlparse(name).query)
            items = list(self.releases.items())
            if second:
                result = {"releases": [{"name": f"projects/{PROJECT}/releases/{k}", "rulesetName": v} for k, v in items[2:]]}
                if self.repeat:
                    result["nextPageToken"] = "next"
                return result
            return {"releases": [{"name": f"projects/{PROJECT}/releases/{k}", "rulesetName": v} for k, v in items[:2]], "nextPageToken": "next"}
        return {"name": name, "source": {"files": [{"name": "test.rules", "content": "" if self.empty else "service ..."}]}}


class TestReadiness(unittest.TestCase):
    def backup(self, reader, folder):
        return m["snapshot"](PROJECT, NUMBER, "staging", STORAGE, reader, folder)

    def test_target_separation(self):
        m["validate_target"]("staging", PROJECT, NUMBER)
        for p, n in [(m["PRODUCTION_ID"], NUMBER), (PROJECT, m["PRODUCTION_NUMBER"])]:
            with self.assertRaisesRegex(ValueError, "separate"):
                m["validate_target"]("staging", p, n)
        with self.assertRaisesRegex(ValueError, "mismatch"):
            m["validate_target"]("production", PROJECT, NUMBER)
        with self.assertRaisesRegex(ValueError, "Unknown"):
            m["validate_target"]("unspecified", PROJECT, NUMBER)

    def test_preflight(self):
        values = ["user@example.invalid", "user@example.invalid", PROJECT, NUMBER, "asia-south2"]
        def fake(*args):
            self.assertIn(args[0], ["config", "auth", "projects", "firestore"])
            return values.pop(0)
        m["preflight"](PROJECT, NUMBER, "asia-south2", fake)
        self.assertEqual(values, [])
        with self.assertRaisesRegex(ValueError, "No active"):
            m["preflight"](PROJECT, NUMBER, "asia-south2", lambda *_: "(unset)")
        values = ["a@example.invalid", "b@example.invalid"]
        with self.assertRaisesRegex(ValueError, "sole active"):
            m["preflight"](PROJECT, NUMBER, "asia-south2", lambda *_: values.pop(0))

    def test_backup_pagination_all_releases_and_tamper(self):
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            count = self.backup(Reader(), folder)
            self.assertEqual(count, 4)
            self.assertEqual(m["verify"](folder), 4)
            path = folder / "rules-000.json"
            path.write_bytes(path.read_bytes() + b" ")
            with self.assertRaisesRegex(ValueError, "checksum"):
                m["verify"](folder)

    def test_missing_storage_or_named_database_blocks(self):
        for label in [STORAGE, "cloud.firestore/cafe-orders"]:
            with TemporaryDirectory() as temp:
                reader = Reader()
                del reader.releases[label]
                folder = Path(temp)
                with self.assertRaisesRegex(ValueError, "Missing required"):
                    self.backup(reader, folder)
                self.assertFalse((folder / "manifest.json").exists())

    def test_changed_rules_block(self):
        with TemporaryDirectory() as temp:
            reader = Reader()
            reader.change = True
            folder = Path(temp)
            with self.assertRaisesRegex(ValueError, "changed"):
                self.backup(reader, folder)
            self.assertFalse((folder / "manifest.json").exists())

    def test_empty_source_and_pagination_loop_block(self):
        for flag, message in [("empty", "Missing rules source"), ("repeat", "Repeated page token")]:
            with TemporaryDirectory() as temp:
                reader = Reader()
                setattr(reader, flag, True)
                with self.assertRaisesRegex(ValueError, message):
                    self.backup(reader, Path(temp))


if __name__ == "__main__":
    unittest.main()
