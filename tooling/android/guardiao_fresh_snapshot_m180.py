"""M180: fresh, bounded, ephemeral UI hierarchy for API35 integrated lab."""
import secrets
import re
import xml.etree.ElementTree as ET
import guardiao_pdf_ui_emulator_smoke as base

def xml_nodes(*,adb_fn=None, token_fn=secrets.token_hex):
    adb_fn=base.adb if adb_fn is None else adb_fn
    token=token_fn(16)
    if not isinstance(token,str) or not re.fullmatch(r"[0-9a-f]{32}",token):
        raise RuntimeError("M180 snapshot token invalid")
    path="/data/local/tmp/negresco_ui_"+token+".xml"
    try:
        # A missing file is required before the capture; never consume old XML.
        adb_fn("shell","rm","-f",path,timeout=10)
        absent=adb_fn("shell","sh","-c","test ! -e "+path+" && echo M180_ABSENT",timeout=10)
        if absent.strip()!="M180_ABSENT":
            raise RuntimeError("M180 snapshot absence unconfirmed")
        status=adb_fn("shell","uiautomator","dump",path,timeout=35)
        if status.strip() not in ("UI hierchary dumped to: "+path,"UI hierarchy dumped to: "+path):
            raise RuntimeError("M180 snapshot completion unconfirmed")
        raw=adb_fn("exec-out","cat",path,timeout=12)
        if not isinstance(raw,str) or not 0<len(raw)<=2_000_000 or "<!DOCTYPE" in raw or "<!ENTITY" in raw:
            raise RuntimeError("M180 snapshot size or format invalid")
        root=ET.fromstring(raw.lstrip("\ufeff"))
        if root.tag!="hierarchy":
            raise RuntimeError("M180 snapshot root invalid")
        found=[]
        # Preserve original nearest-clickable-ancestor semantics. Iterative
        # traversal bounds nodes and depth without logging private values.
        stack=[(root,None,0)]
        while stack:
            item,nearest,depth=stack.pop()
            if depth>100:
                raise RuntimeError("M180 snapshot depth exceeded")
            if item.tag not in ("hierarchy","node"):
                raise RuntimeError("M180 snapshot element invalid")
            props=dict(item.attrib)
            if props.get("clickable")=="true" and props.get("enabled")=="true":
                nearest=props
            if item.tag=="node":
                props["_tap_bounds"]=(nearest or props).get("bounds","")
                found.append(props)
                if len(found)>2500:
                    raise RuntimeError("M180 snapshot node budget exceeded")
            for child in reversed(list(item)):
                stack.append((child,nearest,depth+1))
        if not found:
            raise RuntimeError("M180 snapshot empty")
        return found
    finally:
        # Cleanup failure is a blocked observation, never a valid snapshot.
        adb_fn("shell","rm","-f",path,timeout=10)
        absent=adb_fn("shell","sh","-c","test ! -e "+path+" && echo M180_ABSENT",timeout=10)
        if absent.strip()!="M180_ABSENT":
            raise RuntimeError("M180 snapshot cleanup unconfirmed")
