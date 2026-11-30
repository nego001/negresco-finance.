#!/usr/bin/env python3
"""M170: inspect actual local diagnostic module AARs; no APK or key operation."""
import io
import pathlib
import sys
import zipfile
import xml.etree.ElementTree as ET

PREFIX = "com/negresco/finance/security/"
NORMAL = PREFIX + "NegrescoFinanceSecurityV1Module.class"
QA = frozenset((
    "SyntheticBiometricManualQaActivity",
    "SyntheticBiometricSqlcipherManualQaActivity",
    "SyntheticDebugQaCleanupLedger",
    "SyntheticDebugFinancialLedger",
    "SyntheticDebugPersistentLedger",
    "SyntheticEntryDraft",
    "SyntheticCustomEntryLedger",
    "SyntheticCustomEntryAttempt",
    "SyntheticCustomEntryForm",
    "SyntheticCustomEntrySearch",
    "SyntheticCustomEntrySearchForm",
    "SyntheticCustomEntryChanges",
    "SyntheticCustomOperationRecovery",
    "SyntheticFinancialDashboard",
    "SyntheticFinancialDashboardPanel",
    "SyntheticFinancialPeriodReport",
    "SyntheticFinancialReportPdf",
    "SyntheticFinanceSectionNav",
    "SyntheticHistoryResultsPanel",
    "SyntheticFinancialSchema",
    "SyntheticCustomEntryChangeForm",
    "SyntheticDebugPersistentFinanceActivity",
    "SyntheticDebugQaOrphanInspection",
    "SyntheticDebugQaOrphanResidueGate",
    "SyntheticJournalCrashWorkerService",
))
COMPONENTS = frozenset((
    "SyntheticDebugPersistentFinanceActivity",
    "SyntheticBiometricManualQaActivity",
    "SyntheticBiometricSqlcipherManualQaActivity",
    "SyntheticJournalCrashWorkerService",
))
ANDROID = "{http://schemas.android.com/apk/res/android}"

def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)

def unique_entry(z, name):
    require(z.namelist().count(name)==1, "missing-or-duplicate-entry")
    return z.read(name)

def read_aar(path):
    require(path.is_file() and not path.is_symlink(), "invalid-aar")
    require(0<path.stat().st_size<=64*1024*1024, "invalid-aar-size")
    with zipfile.ZipFile(path) as z:
        with zipfile.ZipFile(io.BytesIO(unique_entry(z,"classes.jar"))) as jar:
            names=jar.namelist()
            require(len(names)==len(set(names)), "duplicate-jar-entry")
            classes={n for n in names if n.endswith(".class")}
        manifest=ET.fromstring(unique_entry(z,"AndroidManifest.xml"))
    require(manifest.tag=="manifest", "invalid-manifest")
    return classes,manifest

def synthetic_names(classes):
    return {n for n in classes if n.startswith(PREFIX+"Synthetic")}

def inspect(debug,release):
    dc,dm=debug
    rc,rm=release
    require(NORMAL in dc and NORMAL in rc, "missing-normal-control")
    require(all(PREFIX+n+".class" in dc for n in QA), "missing-debug-class-control")
    require(not synthetic_names(rc), "synthetic-class-in-release")
    def components(manifest):
        return [(n.get(ANDROID+"name","").rsplit(".",1)[-1],n.get(ANDROID+"exported"))
                for n in manifest.iter() if n.tag in ("activity","activity-alias","service","receiver","provider")]
    d=components(dm)
    r=components(rm)
    require(all(d.count((n,"false"))==1 and sum(name==n for name,_ in d)==1
                for n in COMPONENTS), "debug-component-control")
    require(not any(n.startswith("Synthetic") for n,_ in r), "synthetic-component-in-release")

def select(directory,variant):
    paths=list(directory.glob("*-"+variant+".aar"))
    require(len(paths)==1,"missing-or-ambiguous-aar")
    return paths[0]

def main():
    require(len(sys.argv)==2,"expected-aar-directory")
    directory=pathlib.Path(sys.argv[1])
    inspect(read_aar(select(directory,"debug")),read_aar(select(directory,"release")))
    print("PASS (LAB): M170 Debug AAR positive controls and Release synthetic class/component exclusion")

if __name__=="__main__":
    try:
        main()
    except (RuntimeError,OSError,ValueError,zipfile.BadZipFile,ET.ParseError):
        print("BLOCK (LAB): M170 native AAR isolation unconfirmed",file=sys.stderr)
        raise SystemExit(1)
