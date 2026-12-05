"""R00.32A reproducible offline suite from pinned Git objects, not working-tree imports."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

COMMIT = "29717bcb7521c3322525e1454b72293319019ce4"
FILES = {
    "guard": "102c532d01daefa602bda96af348f5c331c5a57f",
    "guard_test": "fa3ce146c6bffbc4d249b94b20704d1cf1b5db7c",
    "recipient": "ca896797142d576a5aa32984bf28d58cc91ca009",
    "recipient_test": "d5a5d3d9e2d29edf8c635702e9f62bddd4ea9655",
    "zip_custody": "fee3b7bc8a3780800002370b56827ea7b435b58c",
    "zip_custody_test": "17ac2f3179caec8390766e168a045f627e795f98",
    "signed_custody": "96d7e90cd6384f91bf2151b7986e6622ad51ba6a",
    "signed_custody_test": "dac99f6321b5af124b7d1b2d51637eea92efad30",
    "trust_registry": "96f1395cc6e390f4f3dbc8f22c1ad1a7ce6d76a8",
    "trust_registry_test": "9a7622f584825cd0c6b46bf34affbbe1c0bfc034",
    "persistent_registry": "880cd8fbc7f970b17e2ad30f31c1b7ddbff5dc37",
    "persistent_registry_test": "ab35c5730b46b5a2366f5a1f2645ee63aa904f78",
    "registry_witness": "4f75b2acb577867ee9c7a139f88491c5f7144078",
    "registry_witness_test": "29fce10148041e41d767b47fd219b7160de0defa",
    "github_provenance": "66e67c9d2b91ba31dd9e74734951ad6fc253d995",
    "github_provenance_test": "5ec7c45f9a02666604aa0560015e83d3aae13b3d",
    "github_collector": "771bd63b81e8ce9b0289123f2836694deb360c25",
    "github_collector_test": "230613f5201c79daa0ef5ebfe01d607a8dc784b7",
    "unified_trust": "33d71fa0762fddd28eadf2355f09d65cc02c76da",
    "unified_trust_test": "5e2581c02cb11988ebfd4fd2a53a8f22315798d0"
}
COUNTS = {
    "guard_test": 16,
    "recipient_test": 18,
    "zip_custody_test": 25,
    "signed_custody_test": 19,
    "trust_registry_test": 23,
    "persistent_registry_test": 15,
    "registry_witness_test": 15,
    "github_provenance_test": 23,
    "github_collector_test": 20,
    "unified_trust_test": 15
}
CHILD = r'''
import importlib
import json
import sys
import unittest

def fence(event, args):
    if event.startswith("socket.") and event not in ("socket.__new__",):
        raise RuntimeError("R00 test network prohibited")
    if event in ("os.system", "os.exec", "os.posix_spawn", "os.spawn"):
        raise RuntimeError("R00 test process launch prohibited")
    if event == "subprocess.Popen":
        if args[0] != "/usr/bin/openssl":
            raise RuntimeError("R00 test subprocess not allowed")

sys.addaudithook(fence)
sys.path.insert(0, sys.argv[1])
counts = json.loads(sys.argv[2])
results = {}
for suffix, expected in counts.items():
    name = "r00_artifact_" + suffix
    module = importlib.import_module(name)
    suite = unittest.TestSuite()
    for value in vars(module).values():
        if isinstance(value, type) and issubclass(value, unittest.TestCase) and value.__module__ == name:
            suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(value))
    if suite.countTestCases() != expected:
        raise RuntimeError("R00 test inventory mismatch: " + name)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    results[suffix] = dict(run=result.testsRun, failures=len(result.failures),
        errors=len(result.errors), skipped=len(result.skipped),
        expectedFailures=len(result.expectedFailures), unexpectedSuccesses=len(result.unexpectedSuccesses))
print(json.dumps(dict(scope="R00_OFFLINE_PINNED_TESTS_ONLY", results=results,
                     releaseAuthorization=False, decision="HOLD"), sort_keys=True))
good = all(r["run"] == counts[k] and not any(r[x] for x in
    ("failures","errors","skipped","expectedFailures","unexpectedSuccesses")) for k,r in results.items())
raise SystemExit(0 if good else 1)
'''

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], timeout=30,
                                   stderr=subprocess.DEVNULL)

def main():
    if len(sys.argv) != 2:
        print("Usage: python3 tooling/android/r00_artifact_offline_suite.py /absolute/repository", file=sys.stderr)
        return 2
    root = Path(sys.argv[1]).resolve(strict=True)
    if git(root, "rev-parse", COMMIT + "^{commit}").decode().strip() != COMMIT:
        raise ValueError("pinned commit missing")
    with tempfile.TemporaryDirectory(prefix="r00-pinned-suite-") as tmp:
        dest = Path(tmp).resolve()
        home = dest / "home"
        home.mkdir(mode=0o700)
        for suffix, pin in FILES.items():
            name = "r00_artifact_" + suffix + ".py"
            path = "tooling/android/" + name
            row = git(root, "ls-tree", COMMIT, "--", path).decode().strip()
            if row != "100644 blob " + pin + "\t" + path:
                raise ValueError("unexpected committed blob: " + name)
            raw = git(root, "cat-file", "blob", pin)
            if hashlib.sha1(("blob %d\0" % len(raw)).encode() + raw).hexdigest() != pin:
                raise ValueError("blob digest mismatch: " + name)
            (dest / name).write_bytes(raw)
        print("R00 pinned commit:", COMMIT, flush=True)
        print("Verified source/test blobs:", len(FILES), flush=True)
        print("Expected unique tests:", sum(COUNTS.values()), flush=True)
        env = {"PATH": "/usr/bin:/bin", "HOME": str(home), "TMPDIR": str(dest), "LANG": "C.UTF-8"}
        completed = subprocess.run([sys.executable, "-I", "-B", "-c", CHILD,
                                    str(dest), json.dumps(COUNTS)], cwd=dest, env=env,
                                   stdin=subprocess.DEVNULL, timeout=180)
        return completed.returncode

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, subprocess.SubprocessError):
        print("BLOCK: R00 pinned suite preparation/execution incomplete", file=sys.stderr)
        raise SystemExit(1)
