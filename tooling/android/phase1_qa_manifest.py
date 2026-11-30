"""Fail-closed check of the packaged binary manifest using aapt dump xmltree."""
import re
import sys
from pathlib import Path

PACKAGE = "com.negresco.finance.phase1qa"
ACTIVITY = "com.negresco.finance.security.SyntheticDebugPersistentFinanceActivity"
OTA = "expo.modules.updates.ENABLED"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def parse(text):
    roots = []
    stack = []
    for line in text.splitlines():
        m = re.fullmatch(r"(\s*)E: ([\w:.-]+)(?:\s+\(line=\d+\))?\s*", line)
        if m:
            depth = len(m[1])
            while stack and stack[-1][0] >= depth:
                stack.pop()
            node = {"tag": m[2], "attrs": {}, "children": []}
            (stack[-1][1]["children"] if stack else roots).append(node)
            stack.append((depth, node))
            continue
        m = re.fullmatch(r"(\s*)A: ([\w:.-]+)(?:\(0x[\da-fA-F]+\))?=(.*)", line)
        if m:
            require(bool(stack) and len(m[1]) > stack[-1][0], "orphan attribute")
            attrs = stack[-1][1]["attrs"]
            require(m[2] not in attrs, "duplicate attribute")
            attrs[m[2]] = m[3]
        elif line.lstrip().startswith(("E:", "A:")):
            raise ValueError("unrecognized tree line")
    require(len(roots) == 1 and roots[0]["tag"] == "manifest", "invalid manifest root")
    return roots[0]


def string_is(raw, expected):
    # aapt prints a decoded string, optionally followed by its raw representation.
    return raw in (f'"{expected}"', f'"{expected}" (Raw: "{expected}")')


def bool_is(raw, expected):
    if raw is None:
        return False
    m = re.fullmatch(r"\(type 0x12\)0x([\da-fA-F]+)", raw)
    return bool(m and int(m[1], 16) == (0xffffffff if expected else 0))


def verify(text):
    root = parse(text)
    require(string_is(root["attrs"].get("package"), PACKAGE), "wrong package")
    for node in root["children"]:
        if node["tag"].startswith("uses-permission"):
            name = node["attrs"].get("android:name")
            require(name is not None and name.startswith('"'), "unreadable permission")
            require(not name.startswith('"android.permission.INTERNET"'), "INTERNET permission present")
    apps = [n for n in root["children"] if n["tag"] == "application"]
    require(len(apps) == 1, "expected one application")
    app = apps[0]
    require(bool_is(app["attrs"].get("android:debuggable"), True), "not Debug")
    require(bool_is(app["attrs"].get("android:allowBackup"), False), "backup not disabled")
    ota = [n for n in app["children"] if n["tag"] == "meta-data" and string_is(n["attrs"].get("android:name"), OTA)]
    require(len(ota) == 1 and bool_is(ota[0]["attrs"].get("android:value"), False), "OTA not disabled")
    activity = [n for n in app["children"] if n["tag"] == "activity" and string_is(n["attrs"].get("android:name"), ACTIVITY)]
    require(len(activity) == 1 and bool_is(activity[0]["attrs"].get("android:exported"), False), "QA activity not private")


if __name__ == "__main__":
    verify(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print("PASS: packaged binary manifest identity and QA isolation")
