"""M182: fail closed on incomplete isolated Android JNI test reports."""
import sys
from pathlib import Path
import xml.etree.ElementTree as ET

CLASS = "com.negresco.finance.sqlcipher.lab.SyntheticSqlCipherDatabaseInstrumentedTest"
EXPECTED = frozenset((
    "createsEncryptedDatabaseAndReopensWithCorrectPassphrase",
    "rejectsWrongPassphraseWithoutAlteringExistingDatabase",
    "refusesKnownPlaintextSQLiteBeforeNativeOpen",
    "absentFileDoesNotImplicitlyCreateDatabase",
    "refusesDuplicateCreateWithoutOverwritingExistingFile",
    "rejectsTruncatedPreExistingFile",
    "nativeCipherIntegrityCheckReportsHealthyPages",
    "rolledBackTransactionDoesNotReappearAfterKeyedReopen",
    "tamperedEncryptedPageFailsClosedWithoutSilentRecreation",
    "abortedWalTransactionDoesNotLoseEarlierCommittedRecord",
    "committedWalTransactionSurvivesKeyedReopen",
    "killedRemoteProcessDuringUncommittedWalPreservesCommittedRecord",
    "keystoreWrapRestoresSyntheticSqlCipherPassphraseWithoutPlaintextFallback",
    "tamperedKeystoreEnvelopeNeverReleasesSyntheticSqlCipherPassphrase",
    "encryptedWalDoesNotRevealSyntheticMarkerAsPlaintext",
))

def verify(root, expected=EXPECTED, class_name=CLASS):
    root=Path(root)
    if not root.is_dir() or root.is_symlink():
        raise RuntimeError("M182 report directory absent")
    files=sorted(root.rglob("TEST-*.xml"))
    if not files or len(files)>16:
        raise RuntimeError("M182 report file count invalid")
    seen=set()
    for p in files:
        if p.is_symlink() or not p.is_file() or p.stat().st_size>2_000_000:
            raise RuntimeError("M182 report file unsafe")
        raw=p.read_bytes()
        if b"<!DOCTYPE" in raw or b"<!ENTITY" in raw:
            raise RuntimeError("M182 report markup unsafe")
        doc=ET.fromstring(raw)
        if doc.tag!="testsuite":
            raise RuntimeError("M182 unexpected report root")
        cases=doc.findall("testcase")
        if not cases or doc.get("tests")!=str(len(cases)):
            raise RuntimeError("M182 report count mismatch")
        for key in ("failures","errors","skipped"):
            if doc.get(key,"0")!="0":
                raise RuntimeError("M182 nonpassing report")
        for c in cases:
            name=c.get("name")
            if (c.get("classname")!=class_name or name not in expected or name in seen
                    or any(x.tag in ("failure","error","skipped") for x in c)):
                raise RuntimeError("M182 unexpected or nonpassing scenario")
            seen.add(name)
    if seen!=expected:
        raise RuntimeError("M182 incomplete scenario coverage")
    return len(seen)

if __name__=="__main__":
    try:
        if len(sys.argv)!=2:
            raise RuntimeError("M182 report path required")
        count=verify(sys.argv[1])
        print("PASS (LAB): M182 actual SQLCipher JNI database "+str(count)+"/"+str(len(EXPECTED))+" scenarios, zero skips")
    except Exception:
        print("BLOCK (LAB): M182 native database report incomplete",file=sys.stderr)
        raise SystemExit(1)
