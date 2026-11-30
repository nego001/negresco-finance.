"""Local source/input manifest, not an authenticated build attestation."""
import hashlib
import json
import pathlib
import re
import subprocess
import sys

REPOSITORY = "nego001/negresco-finance."
INPUTS = (
    "apps/mobile/package.json",
    "apps/mobile/package-lock.json",
    "apps/mobile/app.json",
    "apps/mobile/modules/negresco-finance-security/android/build.gradle",
    "tooling/android/guardiao_ci_locked_install_m148.mjs",
    "tooling/android/guardiao_portable_metro_m141.mjs",
    "tooling/android/guardiao_moderate_prebuild_integrity_m137.mjs",
    "tooling/android/verify_stable_npm_lock.cjs",
    ".github/workflows/ci.yml",
)
LOCK_PINS = {
    "apps/mobile/package.json": "61bf3916e30b74d248040f236fcb1e9a36e484aadb2331a461509c206849becd",
    "apps/mobile/package-lock.json": "f66d6fd261dea4c82332bf0499058a039774da9dcaa77a6e3c30934e702a7c28",
}

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args],
                                   stderr=subprocess.DEVNULL, timeout=60)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def capture(root, expected_commit, pins=LOCK_PINS):
    root = pathlib.Path(root).resolve(strict=True)
    require(re.fullmatch(r"[0-9a-f]{40}", expected_commit) is not None, "invalid commit")
    require(pathlib.Path(git(root, "rev-parse", "--show-toplevel").decode().strip()).resolve() == root,
            "expected repository root")
    require(git(root, "rev-parse", "HEAD").decode().strip() == expected_commit, "unexpected HEAD")
    require(not git(root, "status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"),
            "working tree not clean")
    tree = git(root, "rev-parse", expected_commit + "^{tree}").decode().strip()
    require(re.fullmatch(r"[0-9a-f]{40}", tree) is not None, "invalid Git tree")
    inventory = {}
    for name in INPUTS:
        path = root / name
        require(path.is_file() and path.resolve() == path, "unsafe or missing input")
        require(path.stat().st_size <= 16 * 1024 * 1024, "input too large")
        committed = git(root, "show", expected_commit + ":" + name)
        actual = path.read_bytes()
        require(actual == committed, "working input differs from commit")
        hashed = digest(actual)
        if name in pins:
            require(hashed == pins[name], "reviewed dependency input changed")
        inventory[name] = {"sha256": hashed, "bytes": len(actual)}
    require(git(root, "rev-parse", "HEAD").decode().strip() == expected_commit and
            not git(root, "status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"),
            "source changed during capture")
    return {"schemaVersion": 1, "scope": "LOCAL_SOURCE_INPUTS_ONLY",
            "repositoryLabel": REPOSITORY, "commit": expected_commit, "tree": tree,
            "inputs": inventory, "artifact": None, "releaseAuthorization": False,
            "decision": "HOLD", "blockers": ["BUILDER_IDENTITY_UNVERIFIED",
                "RESOLVED_NATIVE_DEPENDENCIES_UNVERIFIED", "BUILD_ATTESTATION_MISSING",
                "SIGNED_ARTIFACT_MISSING", "PRODUCTION_GATES_HOLD"]}

def main():
    try:
        require(len(sys.argv) == 3, "expected repository root and reviewed commit")
        print(json.dumps(capture(sys.argv[1], sys.argv[2]), sort_keys=True, indent=2))
        return 0
    except (OSError, ValueError, subprocess.SubprocessError):
        print("BLOCK: source input provenance capture incomplete", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
