// R00: historical CI contract; active HOLD and hardened proposal checked separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
test('M170 AAR isolation rejects leaked synthetic classes and components with Debug positive controls',()=>{
 const lines=[
  'import sys, pathlib, tempfile, zipfile, io, xml.etree.ElementTree as E',
  "sys.path.insert(0,'tooling/android')",
  'import guardiao_native_aar_isolation_m170 as m',
  'def manifest(names):',
  " root=E.Element('manifest'); app=E.SubElement(root,'application')",
  " for n,exported in names: E.SubElement(app,'activity',{m.ANDROID+'name':m.PREFIX.replace('/','.')+n,m.ANDROID+'exported':exported})",
  ' return root',
  'dc={m.NORMAL}|{m.PREFIX+n+".class" for n in m.QA}',
  'dm=manifest([(n,"false") for n in m.COMPONENTS])',
  'rc={m.NORMAL}; rm=manifest([])',
  'm.inspect((dc,dm),(rc,rm))',
  'def reject(d,r,reason):',
  ' try: m.inspect(d,r)',
  ' except RuntimeError as e: assert str(e)==reason',
  ' else: raise AssertionError(reason)',
  'reject((dc,dm),(rc|{m.PREFIX+"SyntheticDebugQaCleanupLedger$Nested.class"},rm),"synthetic-class-in-release")',
  'reject((dc,dm),(rc|{m.PREFIX+"SyntheticFutureClass.class"},rm),"synthetic-class-in-release")',
  'reject((dc,dm),(rc,manifest([("SyntheticFutureComponent","false")])),"synthetic-component-in-release")',
  'reject((dc-{m.PREFIX+"SyntheticDebugQaCleanupLedger.class"},dm),(rc,rm),"missing-debug-class-control")',
  'reject((dc,manifest([(n,"true") for n in m.COMPONENTS])),(rc,rm),"debug-component-control")',
  'reject((dc,dm),(set(),rm),"missing-normal-control")',
  'with tempfile.TemporaryDirectory() as t:',
  ' p=pathlib.Path(t)/"fixture-debug.aar"; b=io.BytesIO()',
  ' with zipfile.ZipFile(b,"w") as j:',
  '  for n in dc: j.writestr(n,b"fixture")',
  ' with zipfile.ZipFile(p,"w") as a:',
  '  a.writestr("classes.jar",b.getvalue()); a.writestr("AndroidManifest.xml",E.tostring(dm))',
  ' actual=m.read_aar(p); m.inspect(actual,(rc,rm))',
  ' assert m.select(pathlib.Path(t),"debug")==p',
 ].join('\n');
 const r=spawnSync('python3',['-B','-c',lines],{encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stderr);
 const w=readFileSync('tooling/android/fixtures/r00-ci-hardening/ci.original.yml.txt','utf8');
 assert.match(w,/:negresco-finance-security:bundleDebugAar --no-daemon --stacktrace/);
 assert.match(w,/guardiao_native_aar_isolation_m170\.py/);
});
