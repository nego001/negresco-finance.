import pathlib
import subprocess
import tempfile
import unittest
from build_provenance_m219 import INPUTS, LOCK_PINS, capture, digest

class SourceProvenance(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = pathlib.Path(self.tmp.name).resolve()
        self.git("init", "-q")
        self.git("config", "user.name", "Disposable QA")
        self.git("config", "user.email", "qa@example.invalid")
        self.pins = {}
        for name in INPUTS:
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            data = ("synthetic fixture: " + name).encode()
            path.write_bytes(data)
            if name in LOCK_PINS:
                self.pins[name] = digest(data)
        self.commit = self.save()

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.root), *args]).decode().strip()

    def save(self):
        self.git("add", ".")
        self.git("commit", "-qm", "disposable fixture")
        return self.git("rev-parse", "HEAD")

    def test_clean_exact_commit(self):
        result = capture(self.root, self.commit, self.pins)
        self.assertEqual(set(result["inputs"]), set(INPUTS))
        self.assertEqual(result["tree"], self.git("rev-parse", "HEAD^{tree}"))
        self.assertEqual(result["commit"], self.commit)
        self.assertEqual(result["decision"], "HOLD")
        self.assertFalse(result["releaseAuthorization"])
        self.assertIsNone(result["artifact"])

    def test_wrong_commit(self):
        with self.assertRaises(ValueError):
            capture(self.root, "a" * 40, self.pins)

    def test_dirty_tracked_input(self):
        (self.root / INPUTS[0]).write_text("changed")
        with self.assertRaises(ValueError):
            capture(self.root, self.commit, self.pins)

    def test_untracked_file(self):
        (self.root / "unexpected.txt").write_text("untracked")
        with self.assertRaises(ValueError):
            capture(self.root, self.commit, self.pins)

    def test_clean_but_unreviewed_lock(self):
        (self.root / INPUTS[1]).write_text("new lock")
        commit = self.save()
        with self.assertRaises(ValueError):
            capture(self.root, commit, self.pins)

    def test_missing_input_in_commit(self):
        (self.root / INPUTS[-1]).unlink()
        commit = self.save()
        with self.assertRaises(ValueError):
            capture(self.root, commit, self.pins)

    def test_wrong_directory(self):
        with self.assertRaises(ValueError):
            capture(self.root / "apps", self.commit, self.pins)

if __name__ == "__main__":
    unittest.main()
