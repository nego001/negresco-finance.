"""API35 chooser-only target discovery; synthetic isolated CI, no raw UI logs."""
import re
import time
import subprocess
import xml.etree.ElementTree as ET
import guardiao_pdf_ui_emulator_smoke as base

LABEL = "Negresco PDF Receiver LAB"
COMPONENT = "com.negresco.pdfreceiver.lab/.ReceiverActivity"
PACKAGES = frozenset(("android", "com.android.intentresolver", "com.google.android.intentresolver", "com.android.systemui"))
BOUNDS = base.BOUNDS

def rect(raw, w, h):
    m = BOUNDS.fullmatch(raw) if isinstance(raw, str) else None
    if not m:
        return None
    x1,y1,x2,y2 = map(int,m.groups())
    if not (0 <= x1 < x2 <= w and 0 <= y1 < y2 <= h):
        return None
    return x1,y1,x2,y2

def inspect(nodes,w,h,*, on_ambiguity=None):
    def ambiguous(reason):
        # M165: fixed diagnostic vocabulary only, no raw UI or geometry.
        if on_ambiguity is not None:
            on_ambiguity(reason)
        return "target-ambiguous",None,None
    if type(nodes) is not list or len(nodes)>2500 or type(w) is not int or type(h) is not int or not (200<=w<=5000 and 200<=h<=5000):
        return "invalid-snapshot",None,None
    if any(type(n) is not dict for n in nodes):
        return "invalid-snapshot",None,None
    matches=[n for n in nodes if n.get("package") in PACKAGES and LABEL in (n.get("text"),n.get("content-desc"))]
    # Exact same label/text and content-description can describe one target;
    # require one geometrically identical clickable ancestor for all labels.
    if matches:
        if any(n.get("enabled")!="true" for n in matches):
            return "target-disabled",None,None
        ancestors={n.get("_tap_bounds","") for n in matches}
        if len(ancestors)!=1:
            # M162: multiple exact labels may occupy distinct chooser regions.
            # Exclude a group only with valid parent and wholly out-of-band
            # label geometry; never choose between two touchable groups.
            band_top,band_bottom=int(h*.13),int(h*.88)
            in_band=[]
            for raw_group in sorted(ancestors):
                group_bounds=rect(raw_group,w,h)
                group_parents=[n for n in nodes if n.get("package") in PACKAGES and n.get("clickable")=="true" and n.get("enabled")=="true" and n.get("bounds")==raw_group and n.get("_tap_bounds")==raw_group]
                if group_bounds is None:
                    return ambiguous("invalid-parent-bounds")
                if not group_parents:
                    return ambiguous("missing-clickable-parent")
                if len(group_parents)!=1:
                    return ambiguous("duplicate-clickable-parent")
                gx1,gy1,gx2,gy2=group_bounds
                if gx2-gx1<16 or gy2-gy1<16 or (gx2-gx1)*(gy2-gy1)>w*h//2:
                    return ambiguous("unsafe-parent-size")
                group=[n for n in matches if n.get("_tap_bounds")==raw_group]
                label_rects=[rect(n.get("bounds"),w,h) for n in group]
                if any(b is None for b in label_rects):
                    return ambiguous("invalid-label-bounds")
                if any(not (gx1<=b[0]<b[2]<=gx2 and gy1<=b[1]<b[3]<=gy2) for b in label_rects):
                    return ambiguous("label-outside-parent")
                if all(b[3]<=band_top or b[1]>=band_bottom for b in label_rects):
                    continue
                if any(not (band_top<b[1]<b[3]<band_bottom) for b in label_rects):
                    return ambiguous("partial-or-mixed-band")
                in_band.append(raw_group)
            if not in_band:
                return ambiguous("no-in-band-group")
            if len(in_band)!=1:
                return ambiguous("multiple-in-band-groups")
            matches=[n for n in matches if n.get("_tap_bounds")==in_band[0]]
            ancestors={in_band[0]}
        raw=next(iter(ancestors))
        bounds=rect(raw,w,h)
        parents=[n for n in nodes if n.get("package") in PACKAGES and n.get("clickable")=="true" and n.get("enabled")=="true" and n.get("bounds")==raw and n.get("_tap_bounds")==raw]
        if bounds is None or len(parents)!=1:
            return "target-parent-unconfirmed",None,None
        x1,y1,x2,y2=bounds
        if (x2-x1)<16 or (y2-y1)<16 or (x2-x1)*(y2-y1)>w*h//2:
            return "target-parent-unsafe",None,None
        eligible=[]
        for n in matches:
            b=rect(n.get("bounds"),w,h)
            if b and x1<=b[0]<b[2]<=x2 and y1<=b[1]<b[3]<=y2 and int(h*.13)<(b[1]+b[3])//2<int(h*.88):
                eligible.append(n)
        if eligible:
            # Reject multiple different label locations instead of guessing.
            if len({n["bounds"] for n in eligible})!=1:
                return "target-label-ambiguous",None,None
            target=eligible[0]
            center=((int(BOUNDS.fullmatch(target["bounds"]).group(1))+int(BOUNDS.fullmatch(target["bounds"]).group(3)))//2,(int(BOUNDS.fullmatch(target["bounds"]).group(2))+int(BOUNDS.fullmatch(target["bounds"]).group(4)))//2)
            for n in nodes:
                if n is parents[0] or n.get("clickable")!="true":
                    continue
                other=rect(n.get("bounds"),w,h)
                if other and other[0]<=center[0]<=other[2] and other[1]<=center[1]<=other[3]:
                    # Ancestors encompassing the whole chooser are not accepted as overlapping targets either.
                    return "target-overlapped",None,None
            return "target-exact",target,None
        category="target-outside-safe-band"
    else:
        category="target-not-observed"
    regions={r for n in nodes if n.get("package") in PACKAGES and n.get("scrollable")=="true" and n.get("enabled")=="true" and (r:=rect(n.get("bounds"),w,h)) is not None and r[2]-r[0]>=w//3 and r[3]-r[1]>=h//8}
    return category,None,next(iter(regions)) if len(regions)==1 else None

def ambiguity_scroll_region(nodes,w,h,reason):
    """M167: observe exactly one scrollable chooser node, never a tap target."""
    if reason!="multiple-in-band-groups":
        return None
    if type(nodes) is not list or len(nodes)>2500 or any(type(n) is not dict for n in nodes):
        return None
    regions=[r for n in nodes if n.get("package") in PACKAGES and
        n.get("scrollable")=="true" and n.get("enabled")=="true" and
        (r:=rect(n.get("bounds"),w,h)) is not None and r[2]-r[0]>=w//3 and r[3]-r[1]>=h//8]
    return regions[0] if len(regions)==1 else None

def final_band_recovery(nodes,w,h,region):
    """M168: one measured scroll for a uniquely verified off-band label."""
    if type(nodes) is not list or len(nodes)>2500 or any(type(n) is not dict for n in nodes):
        return None
    if type(w) is not int or type(h) is not int or not (200<=w<=5000 and 200<=h<=5000):
        return None
    # Require one actual enabled scroll node, not deduplicated rectangles.
    regions=[r for n in nodes if n.get("package") in PACKAGES and
        n.get("scrollable")=="true" and n.get("enabled")=="true" and
        (r:=rect(n.get("bounds"),w,h)) is not None and r[2]-r[0]>=w//3 and r[3]-r[1]>=h//8]
    if len(regions)!=1 or regions[0]!=region:
        return None
    matches=[n for n in nodes if n.get("package") in PACKAGES and LABEL in (n.get("text"),n.get("content-desc"))]
    if not matches or any(n.get("enabled")!="true" for n in matches):
        return None
    if len({n.get("bounds") for n in matches})!=1 or len({n.get("_tap_bounds") for n in matches})!=1:
        return None
    label=rect(matches[0].get("bounds"),w,h)
    raw=matches[0].get("_tap_bounds")
    parent=rect(raw,w,h)
    parents=[n for n in nodes if n.get("package") in PACKAGES and n.get("clickable")=="true" and n.get("enabled")=="true" and n.get("bounds")==raw and n.get("_tap_bounds")==raw]
    if label is None or parent is None or len(parents)!=1:
        return None
    a,b,c,d=parent
    if c-a<16 or d-b<16 or (c-a)*(d-b)>w*h//2:
        return None
    if not (a<=label[0]<label[2]<=c and b<=label[1]<label[3]<=d):
        return None
    x1,y1,x2,y2=region
    center=(label[1]+label[3])//2
    top,bottom=int(h*.13),int(h*.88)
    if top<center<bottom:
        return None
    # Move the label toward the interior of the safe band, not by a
    # guessed fixed direction. Bound the gesture to the observed region.
    aim=top+max(12,h//25) if center<=top else bottom-max(12,h//25)
    signed=aim-center
    cap=(y2-y1)//4
    if cap<12:
        return None
    distance=min(cap,max(12,abs(signed)))
    middle=(y1+y2)//2
    start=middle-distance//2
    end=start+distance
    if signed<0:
        start,end=end,start
    x=(x1+x2)//2
    if not (x1<x<x2 and y1<start<y2 and y1<end<y2):
        return None
    return x,start,x,end

def upward_measured_recovery(nodes,w,h,region):
    """M173: only an upward measured gesture, inside the observed viewport."""
    g=final_band_recovery(nodes,w,h,region)
    if g is None:
        return "geometry-unconfirmed",None
    if g[1]<=g[3]:
        return "downward-disallowed",None
    # Keep gesture endpoints away from screen edge and sheet dismissal area.
    top,bottom=int(h*.13),int(h*.88)
    if not (top<g[1]<bottom and top<g[3]<bottom):
        return "gesture-outside-safe-band",None
    x1,y1,x2,y2=region
    labels=[rect(n.get("bounds"),w,h) for n in nodes
            if n.get("package") in PACKAGES and LABEL in (n.get("text"),n.get("content-desc"))]
    if not labels or any(b is None or not
            (x1<=b[0]<b[2]<=x2 and y1<=b[1]<b[3]<=y2) for b in labels):
        return "label-outside-scroll-region",None
    return "upward-measured",g

def receiver_registered():
    raw=base.adb("shell","cmd","package","query-activities","--brief","-a","android.intent.action.SEND","-t","application/pdf",timeout=15)
    return any(line.strip() in (COMPONENT,"com.negresco.pdfreceiver.lab/com.negresco.pdfreceiver.lab.ReceiverActivity") for line in raw.splitlines())

def observe_final_foreground_loss():
    """M171: at most three passive rechecks after the measured gesture.
    Never relaunch, swipe, tap, or infer that a PDF was delivered.
    """
    allowed={"negresco-app","system-chooser","system-ui","other-or-unknown","unknown"}
    for _ in range(3):
        try:
            environment=base.safe_environment_summary()
            focus=environment.get("foregroundCategory")
            focus=focus if focus in allowed else "unknown"
            alive=environment.get("appProcessAlive") is True
            print("ENV (LAB): M171 post-gesture foreground="+focus+
                  " app-alive="+("yes" if alive else "no"),flush=True)
            if not alive:
                return False
            if focus=="system-chooser" and base.chooser_present():
                print("ENV (LAB): M171 chooser foreground re-observed",flush=True)
                return True
        except (RuntimeError,subprocess.TimeoutExpired):
            print("ENV (LAB): M171 post-gesture observation unavailable",flush=True)
        time.sleep(.5)
    return False

def find_receiver():
    if base.adb("shell","getprop","ro.build.version.sdk",timeout=15).strip()!="35":
        raise RuntimeError("API35 chooser scope required")
    if not receiver_registered():
        print("ENV (LAB): API35 PDF receiver registration unconfirmed",flush=True)
        raise RuntimeError("receiver registration unconfirmed")
    print("ENV (LAB): API35 PDF receiver registered",flush=True)
    scrolls=0
    previous=None
    ambiguity_scrolls=0
    final_recovery_used=False
    final_foreground_recheck_used=False
    early_measured_used=False
    for _ in range(12):
        if not base.chooser_present():
            previous=None
            if final_recovery_used and not final_foreground_recheck_used:
                final_foreground_recheck_used=True
                if observe_final_foreground_loss():
                    # Fresh observations only: no reuse of prior target.
                    continue
            print("ENV (LAB): M171 chooser foreground lost",flush=True)
            raise RuntimeError("chooser foreground lost")
        reasons=[]
        try:
            w,h=base.screen_size()
            nodes=base.xml_nodes()
            category,target,region=inspect(nodes,w,h,on_ambiguity=reasons.append)
            for reason in reasons:
                print("ENV (LAB): API35 duplicate detail "+reason,flush=True)
            if category=="target-ambiguous" and reasons==["multiple-in-band-groups"]:
                region=ambiguity_scroll_region(nodes,w,h,reasons[0])
        except (RuntimeError,ET.ParseError,subprocess.TimeoutExpired):
            category,target,region="snapshot-unavailable",None,None
        print("ENV (LAB): API35 chooser "+category,flush=True)
        if target is not None:
            identity=(target["bounds"],target["_tap_bounds"])
            if previous==identity and base.chooser_present():
                return target
            previous=identity
        else:
            previous=None
            # Only the diagnosed duplicate case may receive a bounded
            # scroll-only retry. No ambiguous target is ever returned.
            recovering=(category=="target-ambiguous" and
                reasons==["multiple-in-band-groups"] and region is not None and
                scrolls<3 and ambiguity_scrolls<2)
            if category in ("target-ambiguous","target-disabled","target-parent-unconfirmed","target-parent-unsafe","target-label-ambiguous","target-overlapped") and not recovering:
                raise RuntimeError("unsafe chooser target")
            # M173: avoid the observed overshoot/duplicate sequence when a
            # unique off-band label already has a safe upward path.
            if category=="target-outside-safe-band" and scrolls==0 and not early_measured_used and region is not None:
                early_measured_used=True
                reason,gesture=upward_measured_recovery(nodes,w,h,region)
                print("ENV (LAB): M173 initial measured policy="+reason,flush=True)
                if gesture is not None:
                    if not base.chooser_present():
                        raise RuntimeError("chooser foreground lost")
                    base.adb("shell","input","swipe",*(str(v) for v in gesture),"500")
                    scrolls+=1
                    print("ENV (LAB): M173 initial upward measured recovery",flush=True)
                    time.sleep(.65)
                    continue
            if (category=="target-outside-safe-band" and scrolls==3 and
                ambiguity_scrolls==2 and not final_recovery_used and region is not None):
                reason,gesture=upward_measured_recovery(nodes,w,h,region)
                print("ENV (LAB): M173 final measured policy="+reason,flush=True)
                if gesture is None:
                    # Do not repeatedly evaluate a rejected final gesture.
                    final_recovery_used=True
                    raise RuntimeError("M173 final measured gesture rejected")
                if gesture is not None:
                    if not base.chooser_present():
                        raise RuntimeError("chooser foreground lost")
                    final_recovery_used=True
                    base.adb("shell","input","swipe",*(str(v) for v in gesture),"650")
                    scrolls+=1
                    print("ENV (LAB): M168 unique off-band measured recovery",flush=True)
            if region is not None and scrolls<3:
                if not base.chooser_present():
                    raise RuntimeError("chooser foreground lost")
                x1,y1,x2,y2=region
                x=(x1+x2)//2
                y0=y1+3*(y2-y1)//4
                y1=y1+(y2-y1)//4
                if recovering:
                    # A short first forward exploration, then reverse once.
                    # Both gestures remain within the observed scroll region.
                    middle=(y0+y1)//2
                    delta=max(1,(y0-y1)//4)
                    y0,y1=middle+delta,middle-delta
                    if ambiguity_scrolls==1:
                        y0,y1=y1,y0
                    ambiguity_scrolls+=1
                base.adb("shell","input","swipe",str(x),str(y0),str(x),str(y1),"300")
                scrolls+=1
                print("ENV (LAB): API35 chooser observed-scroll-region gesture",flush=True)
                if recovering:
                    print("ENV (LAB): M167 duplicate-only bounded exploration",flush=True)
        time.sleep(.65)
    print("ENV (LAB): M171 chooser snapshot budget exhausted",flush=True)
    raise RuntimeError("API35 exact chooser receiver not confirmed")
