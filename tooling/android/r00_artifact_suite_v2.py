"""R00.34A: pinned offline execution; Python audit hooks are not an OS sandbox."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

COMMIT = "b2772b0054bf13786ba44b5f9b8102e19c95d146"
PREFIX = "r00_artifact_"
MANIFEST_SHA256 = "5557a07282b03fd5d211f28038723a2028c6da17880ba2bb3ccc64ebb3a3a879"
LIMIT = 1024 * 1024
COUNTS = dict(audit_chain_test=16, audit_checkpoint_store_test=9, audit_checkpoint_test=12,
              audit_verifier_test=15, checkpoint_recovery_test=10, concurrency_test=8,
              external_checkpoint_test=10, github_collector_test=20, github_provenance_test=23,
              guard_test=16, journal_test=10, mandatory_journal_test=6, persistent_registry_test=15,
              recipient_test=18, recovery_authority_test=12, recovery_policy_test=8, recovery_test=10,
              registry_witness_test=15, signed_custody_test=19, trust_registry_test=23,
              unified_trust_test=15, zip_custody_test=25)
CHILD = r'''
import importlib
import json
import sys
import unittest

def fence(event, args):
    if event.startswith("socket.") and event != "socket.__new__":
        raise RuntimeError("offline network prohibited")
    if event in ("os.system", "os.exec", "os.spawn"):
        raise RuntimeError("process launch prohibited")
    if event == "os.posix_spawn" and args[0] != "/usr/bin/openssl":
        raise RuntimeError("spawn not permitted")
    if event == "subprocess.Popen" and args[0] != "/usr/bin/openssl":
        raise RuntimeError("subprocess not permitted")

sys.addaudithook(fence)
sys.path.insert(0, sys.argv[1])
counts = json.loads(sys.argv[2])
results, ids = {}, set()
for suffix, expected in counts.items():
    name = "r00_artifact_" + suffix
    module = importlib.import_module(name)
    suite = unittest.TestSuite()
    for value in vars(module).values():
        if isinstance(value, type) and issubclass(value, unittest.TestCase) and value.__module__ == name:
            tests = unittest.defaultTestLoader.loadTestsFromTestCase(value)
            for test in tests:
                if test.id() in ids:
                    raise RuntimeError("duplicate test ID")
                ids.add(test.id())
            suite.addTests(tests)
    if suite.countTestCases() != expected:
        raise RuntimeError("inventory mismatch: " + name)
    result = unittest.TextTestRunner(verbosity=1).run(suite)
    results[suffix] = dict(run=result.testsRun, failures=len(result.failures), errors=len(result.errors),
        skipped=len(result.skipped), expectedFailures=len(result.expectedFailures),
        unexpectedSuccesses=len(result.unexpectedSuccesses))
good = all(r["run"] == counts[k] and not any(r[x] for x in
    ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")) for k,r in results.items())
print(json.dumps(dict(results=results, uniqueTests=len(ids), passed=good), sort_keys=True))
raise SystemExit(0 if good else 1)
'''


def blob(raw):
    return hashlib.sha1(("blob %d\0" % len(raw)).encode() + raw).hexdigest()


def pins():
    raw = Path(__file__).with_name("r00_artifact_suite_v2.pins").read_bytes()
    if hashlib.sha256(raw).hexdigest() != MANIFEST_SHA256:
        raise ValueError("pin manifest mismatch")
    rows = [line.split() for line in raw.decode("ascii").splitlines()]
    result = dict(rows)
    if len(rows) != 43 or len(result) != 43 or set(COUNTS) != {k for k in result if k.endswith("_test")}:
        raise ValueError("pin inventory mismatch")
    return result


def git(root, env, *args):
    return subprocess.check_output(["/usr/bin/git", "--no-replace-objects", "-C", str(root), *args],
                                   env=env, timeout=30, stderr=subprocess.DEVNULL)


def run(mode, root):
    expected = pins()
    with tempfile.TemporaryDirectory(prefix="r00-suite-v2-") as tmp:
        dest = Path(tmp)
        home = dest / "home"
        home.mkdir(mode=0o700)
        env = {"PATH": "/usr/bin:/bin", "HOME": str(home), "TMPDIR": str(dest), "LANG": "C.UTF-8",
               "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_TERMINAL_PROMPT": "0",
               "GIT_NO_LAZY_FETCH": "1"}
        if mode == "git":
            if git(root, env, "rev-parse", COMMIT + "^{commit}").decode().strip() != COMMIT:
                raise ValueError("pinned commit missing")
        else:
            names = {x.name for x in root.glob(PREFIX + "*.py")}
            if names != {PREFIX + k + ".py" for k in expected}:
                raise ValueError("snapshot inventory mismatch")
        for suffix, pin in expected.items():
            name = PREFIX + suffix + ".py"
            if mode == "git":
                path = "tooling/android/" + name
                if git(root, env, "ls-tree", COMMIT, "--", path).decode().strip() != "100644 blob " + pin + "\t" + path:
                    raise ValueError("tree mismatch: " + name)
                if int(git(root, env, "cat-file", "-s", pin)) > LIMIT:
                    raise ValueError("blob size limit")
                raw = git(root, env, "cat-file", "blob", pin)
            else:
                path = root / name
                if path.is_symlink() or not path.is_file():
                    raise ValueError("unsafe snapshot entry")
                with path.open("rb") as stream:
                    raw = stream.read(LIMIT + 1)
            if len(raw) > LIMIT or blob(raw) != pin:
                raise ValueError("blob mismatch: " + name)
            (dest / name).write_bytes(raw)
        completed = subprocess.run(["/usr/bin/python3", "-I", "-B", "-c", CHILD, str(dest), json.dumps(COUNTS)],
                                   cwd=dest, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                   text=True, timeout=180)
        result = json.loads(completed.stdout)
        if completed.returncode or result.get("passed") is not True or result.get("uniqueTests") != sum(COUNTS.values()):
            raise ValueError("test execution failed")
        return dict(result, scope="R00_OFFLINE_PINNED_TESTS_ONLY", sourceMode=mode, referenceCommit=COMMIT,
                    verifiedBlobs=len(expected), releaseAuthorization=False, decision="HOLD")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("git", "snapshot"))
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.mode, args.root.resolve(strict=True)), sort_keys=True))
    except (OSError, ValueError, subprocess.SubprocessError):
        print(json.dumps(dict(passed=False, scope="R00_OFFLINE_PINNED_TESTS_ONLY",
                              releaseAuthorization=False, decision="HOLD")))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
