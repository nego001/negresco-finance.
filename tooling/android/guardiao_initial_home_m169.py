"""M169: read-only initial Home re-observation after original wait failure."""
import time
import subprocess
import xml.etree.ElementTree as ET
import guardiao_candidate_release_root_v4_api28_pdf_lab as candidate
import guardiao_candidate_release_v4_scoped_triplet_api28_lab as geometry
import guardiao_original_release_same_process_lab as home
from guardiao_embedded_return_m158 import CATEGORIES

BASE = candidate.BASE
BANNER = "Seu universo, suas escolhas."

def banner_matches(nodes):
    if type(nodes) is not list or len(nodes)>2500 or any(type(n) is not dict for n in nodes):
        return []
    return [n for n in nodes if n.get("package")==BASE.PACKAGE and
            n.get("enabled")=="true" and n.get("class")=="android.widget.TextView" and
            any(isinstance(v,str) and " ".join(v.split())==BANNER
                for v in (n.get("text"),n.get("content-desc")))]

def banner_category(nodes,w,h):
    matches=banner_matches(nodes)
    if len(matches)!=1:
        return "banner-absent" if not matches else "banner-ambiguous"
    bounds=matches[0].get("bounds")
    rect=BASE.BOUNDS.fullmatch(bounds) if isinstance(bounds,str) else None
    if rect is None:
        return "banner-bounds-unconfirmed"
    x1,y1,x2,y2=map(int,rect.groups())
    if not (0<=x1<x2<=w and 0<=y1<y2<=h):
        return "banner-bounds-unconfirmed"
    return "banner-exact"

def recover_initial_home(original_wait, *, enabled=False,
                         pid_fn=home.observed_single_app_pid,
                         environment_fn=BASE.safe_environment_summary,
                         nodes_fn=BASE.xml_nodes, size_fn=BASE.screen_size,
                         geometry_fn=geometry.scoped_triplet_category,
                         pause=time.sleep):
    pid=pid_fn()
    if not pid:
        raise RuntimeError("M169 initial PID unavailable")
    def check():
        env=environment_fn()
        if (pid_fn()!=pid or env.get("appProcessAlive") is not True or
                env.get("foregroundCategory")!="negresco-app"):
            raise RuntimeError("M169 initial PID or foreground lost")
    consecutive=0
    for _ in range(5):
        check()
        try:
            w,h=size_fn()
            nodes=nodes_fn()
            category=banner_category(nodes,w,h)
            layout=geometry_fn(nodes,w,h)
        except (RuntimeError,ET.ParseError,subprocess.TimeoutExpired):
            category,layout="snapshot-unavailable","snapshot-unavailable"
        if layout not in CATEGORIES:
            raise RuntimeError("M169 unknown geometry category")
        check()
        print("ENV (LAB): M169 initial Home "+category+" / "+layout,flush=True)
        consecutive=consecutive+1 if category=="banner-exact" and layout==geometry.PASS else 0
        if consecutive==2:
            # Original lookup must still succeed; validate its result too.
            result=original_wait("Seu universo",retries=1,scroll=False,enabled=enabled)
            check()
            if not banner_matches([result]):
                raise RuntimeError("M169 original banner identity unconfirmed")
            print("PASS (LAB): M169 initial Home recovered by passive observations",flush=True)
            return result
        pause(.5)
    raise RuntimeError("M169 initial Home remains unconfirmed")
