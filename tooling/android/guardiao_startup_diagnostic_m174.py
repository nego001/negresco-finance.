"""M174: bounded, read-only startup failure classification; synthetic CI only."""
import re
import subprocess
import xml.etree.ElementTree as ET
import guardiao_candidate_release_root_v4_api28_pdf_lab as candidate
import guardiao_original_release_same_process_lab as home

BASE=candidate.BASE
# Fixed markers only. Never emit a raw log line, exception, PID or UI value.
MARKERS=(
    ("rn-js-exception", r"\b(?:JavascriptException|JSApplicationIllegalArgumentException)\b"),
    ("rn-error-tag", r"^E/ReactNativeJS\s*\("),
    ("android-fatal", r"\bFATAL EXCEPTION\b"),
    ("bundle-load-error", r"Unable to load script|Could not load (?:JS|JavaScript) bundle"),
    ("hermes-error", r"\bHermesRuntimeException\b"),
    ("native-link-error", r"\bUnsatisfiedLinkError\b"),
    ("expo-updates-error", r"^E/(?:ExpoUpdates|UpdatesController)\s*\("),
)
ALLOWED_CLASSES=frozenset(("android.view.View","android.view.ViewGroup","android.widget.FrameLayout",
                          "android.widget.LinearLayout","android.widget.TextView","android.widget.ScrollView",
                          "android.webkit.WebView","android.widget.ImageView"))
HOME_LABELS=("Início","Pix","Negresco")
def classify_log(raw,pid):
    if not isinstance(raw,str) or len(raw)>512000 or not isinstance(pid,str) or not re.fullmatch(r"[1-9][0-9]{0,8}",pid):
        return ("log-unavailable",)
    # Android brief format includes the emitting PID. Recheck it even
    # though the command is already PID-filtered.
    lines=[]
    for line in raw.splitlines():
        match=re.match(r"^[VDIWEFA]/[^\r\n(]{1,100}\(\s*([0-9]+)\):",line)
        if match and match.group(1)==pid:
            lines.append(line)
    if not lines:
        return ("no-matching-log-lines",)
    result=tuple(name for name,pattern in MARKERS if any(re.search(pattern,l) for l in lines))
    return result or ("no-allowlisted-error-marker",)

def classify_ui(nodes):
    if type(nodes) is not list or len(nodes)>2500 or any(type(n) is not dict for n in nodes):
        return "snapshot-invalid"
    owned=[n for n in nodes if n.get("package")==BASE.PACKAGE]
    if not owned:
        return "no-app-owned-node"
    if any(n.get("class")=="android.webkit.WebView" for n in owned):
        return "app-webview-present"
    tabs=sum(any(n.get("text")==label or n.get("content-desc")==label for n in owned) for label in HOME_LABELS)
    if tabs==3:
        return "three-tab-labels-present"
    if tabs:
        return "partial-tab-labels"
    if any(n.get("class")=="android.widget.TextView" and
           any(isinstance(v,str) and v.strip() for v in (n.get("text"),n.get("content-desc"))) for n in owned):
        return "app-text-without-tabs"
    if all(n.get("class") in ALLOWED_CLASSES for n in owned):
        return "app-container-without-text"
    return "other-app-hierarchy"

def emit(*,pid_fn=home.observed_single_app_pid, nodes_fn=BASE.xml_nodes, adb_fn=BASE.adb):
    try:
        pid=pid_fn()
        if not isinstance(pid,str) or not re.fullmatch(r"[1-9][0-9]{0,8}",pid):
            print("ENV (LAB): M174 startup diagnostic PID unavailable",flush=True)
            return
        try:
            ui=classify_ui(nodes_fn())
        except (RuntimeError,ET.ParseError,subprocess.TimeoutExpired):
            ui="snapshot-unavailable"
        try:
            raw=adb_fn("shell","logcat","-d","--pid="+pid,"-t","300","-v","brief",timeout=15)
            markers=classify_log(raw,pid)
        except (RuntimeError,subprocess.TimeoutExpired):
            markers=("log-unavailable",)
        if pid_fn()!=pid:
            print("ENV (LAB): M174 startup diagnostic PID changed",flush=True)
            return
        print("ENV (LAB): M174 startup hierarchy="+ui,flush=True)
        for marker in markers:
            print("ENV (LAB): M174 startup log category="+marker,flush=True)
    except Exception:
        # Diagnostics must never replace the original failed startup gate.
        print("ENV (LAB): M174 startup diagnostic unavailable",flush=True)
