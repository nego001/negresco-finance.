import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
test('M182 dedicated JNI lab requires exact non-skipped scenarios and never distributes APK',()=>{
 const workflow=readFileSync('.github/workflows/sqlcipher-runtime-m182.yml','utf8');
 const source=readFileSync('tooling/sqlcipher-android-lab/src/androidTest/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticSqlCipherDatabaseInstrumentedTest.kt','utf8');
 assert.match(workflow,/branches: \[lab\/p01-guardiao-distribution-rehearsal-m159-v1\]/);
 assert.match(workflow,/connectedDebugAndroidTest --no-daemon -Pandroid.testInstrumentationRunnerArguments.class=com.negresco.finance.sqlcipher.lab.SyntheticSqlCipherDatabaseInstrumentedTest/);
 assert.doesNotMatch(workflow,/upload-artifact|apps\/mobile|secrets\.|contents: write|gh release/);
 const names=[...source.matchAll(/@Test\s+fun\s+(\w+)\(/g)].map(m=>m[1]);
 const py=[
  'import sys,tempfile,pathlib,xml.etree.ElementTree as ET,json',
  "sys.path.insert(0,'tooling/android')",
  'import sqlcipher_runtime_report_m182 as m',
  'assert set(json.loads(sys.argv[1]))==m.EXPECTED',
  'def trial(mode):',
  ' with tempfile.TemporaryDirectory() as d:',
  '  names=sorted(m.EXPECTED)',
  '  if mode=="missing": names.pop()',
  '  if mode=="duplicate": names.append(names[0])',
  '  root=ET.Element("testsuite",tests=str(len(names)),failures="0",errors="0",skipped="0")',
  '  for name in names: ET.SubElement(root,"testcase",name=name,classname=m.CLASS)',
  '  if mode=="skip": ET.SubElement(root[0],"skipped")',
  '  if mode=="fail": ET.SubElement(root[0],"failure")',
  '  if mode=="class": root[0].set("classname","unexpected")',
  '  if mode=="count": root.set("tests","0")',
  '  if mode=="aggregate": root.set("errors","1")',
  '  ET.ElementTree(root).write(pathlib.Path(d)/"TEST-fixture.xml")',
  '  try: result=m.verify(d)',
  '  except RuntimeError: assert mode!="valid"',
  '  else: assert mode=="valid" and result==len(m.EXPECTED)',
  'for mode in ("valid","missing","duplicate","skip","fail","class","count","aggregate"): trial(mode)',
 ].join('\n');
 const r=spawnSync('python3',['-B','-c',py,JSON.stringify(names)],{encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stderr);
});
