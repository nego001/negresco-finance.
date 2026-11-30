"""M214: exact financial instrumentation report audit; never physical QA."""
import json
import pathlib
import sys
import xml.etree.ElementTree as ET

INVENTORY = pathlib.Path(__file__).with_name("sqlcipher_financial_inventory_m214.json")

def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)

def expected_cases():
    inventory = json.loads(INVENTORY.read_text(encoding="utf-8"))
    require(len(inventory) == 6, "class inventory mismatch")
    cases = {(cls, name) for cls, names in inventory.items() for name in names}
    require(len(cases) == 105 and sum(map(len, inventory.values())) == 105, "case inventory mismatch")
    return set(inventory), cases

def verify(root):
    classes, expected = expected_cases()
    root = pathlib.Path(root)
    require(root.is_dir() and not root.is_symlink(), "invalid report directory")
    files = sorted(root.rglob("TEST-*.xml"))
    require(0 < len(files) <= 64, "invalid report file count")
    seen = set()
    for path in files:
        require(path.is_file() and not path.is_symlink() and
                0 < path.stat().st_size <= 8_000_000, "unsafe report file")
        raw = path.read_bytes()
        require(b"<!DOCTYPE" not in raw.upper() and b"<!ENTITY" not in raw.upper(), "unsafe XML")
        doc = ET.fromstring(raw)
        require(doc.tag in ("testsuite", "testsuites"), "invalid report root")
        suites = [doc] if doc.tag == "testsuite" else doc.findall("testsuite")
        require(bool(suites), "missing report suite")
        cases = []
        for suite in suites:
            direct = suite.findall("testcase")
            require(suite.get("tests") == str(len(direct)), "suite test count mismatch")
            for field, tag in (("failures", "failure"), ("errors", "error"), ("skipped", "skipped")):
                actual = sum(case.find(tag) is not None for case in direct)
                require(suite.get(field, "0") == str(actual), "suite result count mismatch")
                if field != "skipped":
                    require(actual == 0, "nonpassing report suite")
            require(not any(child.tag in ("failure", "error") for child in suite), "suite-level failure")
            cases.extend(direct)
        require(len(cases) == sum(1 for _ in doc.iter("testcase")), "nested or unaccounted case")
        if doc.tag == "testsuites":
            require(not any(child.tag in ("failure", "error") for child in doc), "report-level failure")
            for field, total in (("tests", len(cases)), ("failures", 0), ("errors", 0),
                                 ("skipped", sum(c.find("skipped") is not None for c in cases))):
                require(doc.get(field, str(total)) == str(total), "report aggregate mismatch")
        for case in cases:
            cls = case.get("classname")
            if cls not in classes:
                continue
            pair = (cls, case.get("name"))
            require(pair in expected and pair not in seen, "unknown or duplicate financial case")
            require(not any(child.tag in ("failure", "error", "skipped") for child in case), "nonpassing financial case")
            require(case.get("status", "run") in ("run", "passed"), "unexpected financial case status")
            seen.add(pair)
    require(seen == expected, "incomplete financial case evidence")
    return len(seen)

if __name__ == "__main__":
    try:
        require(len(sys.argv) == 2, "expected report directory")
        count = verify(sys.argv[1])
        print(f"PASS (LAB): M214 exact financial Android evidence {count}/105; physical QA NOT proven")
    except (OSError, ValueError, RuntimeError, ET.ParseError):
        print("BLOCK (LAB): M214 financial instrumentation evidence incomplete", file=sys.stderr)
        raise SystemExit(1)
