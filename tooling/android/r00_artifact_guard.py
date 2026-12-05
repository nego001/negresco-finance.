"""R00 evidence-only staging guard. No network, signing or publication."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import xml.etree.ElementTree as ET

MAX_FILE = 8 * 1024 * 1024
MAX_TOTAL = 32 * 1024 * 1024
MAX_FILES = 128
MAX_ENTRIES = 512
MAX_DEPTH = 6
POLICY = {
    "negresco-npm-lock-m221": ("temp", "negresco-npm-lock-m221.json", "NPM_LOCK_METADATA_ONLY"),
    "negresco-source-inputs-m219": ("temp", "negresco-source-inputs-m219.json", "LOCAL_SOURCE_INPUTS_ONLY"),
    "negresco-native-dependencies-m220": ("temp", "negresco-native-dependencies-m220.json", "NATIVE_DIAGNOSTIC_MODULE_GRAPH_ONLY"),
    "expo-native-synthetic-test-reports": ("workspace", "apps/mobile/modules/negresco-finance-security/android/build/outputs/androidTest-results/connected", "junit"),
    "native-lock-emulator-test-reports": ("workspace", "tooling/native-lock-android-lab/build/outputs/androidTest-results/connected", "junit"),
    "sqlcipher-emulator-test-reports": ("workspace", "tooling/sqlcipher-android-lab/build/outputs/androidTest-results/connected", "junit"),
}
SAFE_COMPONENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,199}\Z")
SAFE_JUNIT = re.compile(r"TEST-[A-Za-z0-9][A-Za-z0-9_.-]{0,190}\.xml\Z")
FORBIDDEN_SUFFIXES = {".apk", ".aab", ".aar", ".jar", ".jks", ".keystore", ".p12", ".pfx", ".pem", ".key", ".sig", ".zip", ".tar", ".gz", ".so", ".dex"}
SECRET = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|"
    r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b|"
    r"\bBearer\s+[A-Za-z0-9._~+/\-]{12,}|"
    r"(?i:\b(?:password|passwd|client[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token|private[_-]?key)\b)[\"']?\s*[:=]\s*[\"']?[^\s\"'<>,;}{]{4,}"
)

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def real_dir(path):
    require(path.is_absolute() and path.resolve(strict=True) == path, "unsafe directory path")
    require(stat.S_ISDIR(path.lstat().st_mode), "not a directory")
    return path

def component(name):
    require(SAFE_COMPONENT.fullmatch(name) is not None and name not in (".", ".."), "unsafe path component")
    require(not any(part.lower() in FORBIDDEN_SUFFIXES for part in Path(name).suffixes), "forbidden binary or signing extension")

def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result

def nonfinite(_):
    raise ValueError("nonfinite JSON number")

def scan(text):
    require(SECRET.search(text) is None, "possible credential in evidence")

def scan_json(value):
    pending = [value]
    count = 0
    while pending:
        item = pending.pop()
        count += 1
        require(count <= 500000, "JSON complexity limit")
        if isinstance(item, dict):
            pending.extend(item.keys())
            pending.extend(item.values())
        elif isinstance(item, list):
            pending.extend(item)
        elif isinstance(item, str):
            scan(item)

def validate(raw, kind):
    require(raw and len(raw) <= MAX_FILE, "invalid file size")
    text = raw.decode("utf-8", errors="strict")
    require("\x00" not in text, "binary content")
    scan(text)
    if kind == "junit":
        require(re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", text, re.I) is None, "XML declarations forbidden")
        doc = ET.fromstring(text)
        require(doc.tag in ("testsuite", "testsuites"), "invalid JUnit root")
        require(doc.tag == "testsuite" or bool(doc.findall("testsuite")), "empty JUnit suites")
        nodes = 0
        for node in doc.iter():
            nodes += 1
            require(nodes <= 100000, "XML complexity limit")
            for value in list(node.attrib.values()) + [node.text or "", node.tail or ""]:
                scan(value)
    else:
        doc = json.loads(text, object_pairs_hook=unique_pairs, parse_constant=nonfinite)
        require(isinstance(doc, dict) and type(doc.get("schemaVersion")) is int and doc["schemaVersion"] == 1
                and doc.get("scope") == kind and doc.get("releaseAuthorization") is False, "invalid evidence envelope")
        if kind == "NPM_LOCK_METADATA_ONLY":
            require(isinstance(doc.get("components"), list) and type(doc.get("componentCount")) is int
                    and doc["componentCount"] == len(doc["components"]) and doc["componentCount"] > 0, "invalid lock inventory")
        elif kind == "LOCAL_SOURCE_INPUTS_ONLY":
            require(doc.get("decision") == "HOLD" and "artifact" in doc and doc["artifact"] is None
                    and isinstance(doc.get("inputs"), dict) and bool(doc["inputs"]), "invalid source inventory")
        elif kind == "NATIVE_DIAGNOSTIC_MODULE_GRAPH_ONLY":
            graphs = doc.get("graphs")
            require(isinstance(graphs, dict) and set(graphs) == {"releaseRuntimeClasspath", "debugRuntimeClasspath"}
                    and all(isinstance(v, list) and v for v in graphs.values()), "invalid native graph")
        scan_json(doc)

def read_regular(path):
    require(path.resolve(strict=True) == path, "symlink or escaped source")
    before = path.lstat()
    require(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and 0 < before.st_size <= MAX_FILE, "unsafe source file")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        opened = os.fstat(stream.fileno())
        require(stat.S_ISREG(opened.st_mode) and opened.st_nlink == 1 and
                (opened.st_dev, opened.st_ino) == (before.st_dev, before.st_ino), "source changed before read")
        raw = stream.read(MAX_FILE + 1)
        after = os.fstat(stream.fileno())
        require(len(raw) == before.st_size == after.st_size and before.st_mtime_ns == after.st_mtime_ns
                and before.st_ctime_ns == after.st_ctime_ns and after.st_nlink == 1, "source changed during read")
    return raw

def collect(source, kind):
    if kind != "junit":
        component(source.name)
        return [(source.name, source)]
    real_dir(source)
    pending = [(source, 0)]
    files = []
    entries = 0
    while pending:
        directory, depth = pending.pop()
        require(depth <= MAX_DEPTH, "report nesting limit")
        real_dir(directory)
        with os.scandir(directory) as children:
            for entry in children:
                entries += 1
                require(entries <= MAX_ENTRIES, "report entry limit")
                component(entry.name)
                path = Path(entry.path)
                require(not entry.is_symlink(), "symlink in reports")
                if entry.is_dir(follow_symlinks=False):
                    pending.append((path, depth + 1))
                else:
                    require(entry.is_file(follow_symlinks=False) and SAFE_JUNIT.fullmatch(entry.name), "unexpected report file")
                    files.append((path.relative_to(source).as_posix(), path))
                    require(len(files) <= MAX_FILES, "report file count limit")
    require(files, "missing JUnit reports")
    return sorted(files)

def write_new(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    real_dir(path.parent)
    with path.open("xb") as stream:
        stream.write(data)
    require(read_regular(path) == data, "staged content mismatch")

def stage(name, workspace, temp):
    require(name in POLICY, "unknown evidence route")
    workspace, temp = real_dir(Path(workspace)), real_dir(Path(temp))
    area, relative, kind = POLICY[name]
    root = temp if area == "temp" else workspace
    source = root / relative
    require(source.is_relative_to(root), "source outside approved root")
    files = collect(source, kind)
    approved = []
    total = 0
    for relative_name, path in files:
        raw = read_regular(path)
        total += len(raw)
        require(total <= MAX_TOTAL, "aggregate evidence size limit")
        validate(raw, kind)
        approved.append((relative_name, raw))
    parent = temp / "r00-artifacts"
    parent.mkdir(mode=0o700, exist_ok=True)
    real_dir(parent)
    destination = parent / name
    destination.mkdir(mode=0o700)  # reject reuse, including existing symlinks
    records = []
    for relative_name, raw in approved:
        target = destination / relative_name
        require(target.is_relative_to(destination), "stage path escaped")
        write_new(target, raw)
        records.append({"path": relative_name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()})
    receipt = {"schemaVersion": 1, "scope": "R00_EVIDENCE_STAGING_ONLY",
               "releaseAuthorization": False, "artifact": name, "files": records, "totalBytes": total}
    write_new(destination / "R00-EVIDENCE-MANIFEST.json", (json.dumps(receipt, sort_keys=True, indent=2) + "\n").encode("utf-8"))
    return receipt

def main():
    try:
        require(len(sys.argv) == 2, "expected evidence route")
        stage(sys.argv[1], os.environ["GITHUB_WORKSPACE"], os.environ["RUNNER_TEMP"])
        print("PASS: R00 evidence staging; no release authorization")
        return 0
    except (OSError, ValueError, UnicodeError, ET.ParseError, KeyError, RecursionError):
        print("BLOCK: R00 evidence staging rejected", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
