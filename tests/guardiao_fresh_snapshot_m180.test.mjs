import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
test('M180 fresh hierarchy requires absence, exact completion, bounded parsing and cleanup',()=>{
 const code=[
  'import sys',
  "sys.path.insert(0,'tooling/android')",
  'import guardiao_fresh_snapshot_m180 as m',
  'import xml.etree.ElementTree as ET',
  'p="/data/local/tmp/negresco_ui_"+"a"*32+".xml"',
  'good=\'<hierarchy><node clickable="true" enabled="true" bounds="[0,0][100,100]"><node text="private-value" bounds="[1,1][20,20]"/></node></hierarchy>\'',
  'def run(raw=good,status=None,absent=True,cleanup=True,expect=True):',
  ' calls=[]; checks=0',
  ' def adb(*args,**kwargs):',
  '  nonlocal checks',
  '  calls.append(args)',
  '  if args[:3]==("shell","rm","-f"): assert args[3]==p; return ""',
  '  if args[:4]==("shell","test","!","-e"):',
  '   checks+=1',
  '   assert args[4]==p',
  '   if not (absent if checks==1 else cleanup): raise RuntimeError("file exists")',
  '   return ""',
  '  if args[:3]==("shell","uiautomator","dump"): assert args[3]==p; return status if status is not None else "UI hierchary dumped to: "+p',
  '  if args[:2]==("exec-out","cat"): assert args[2]==p; return raw',
  '  raise AssertionError(args)',
  ' try:',
  '  nodes=m.xml_nodes(adb_fn=adb,token_fn=lambda _:"a"*32)',
  ' except (RuntimeError,ET.ParseError):',
  '  assert not expect',
  ' else:',
  '  assert expect and nodes[1]["_tap_bounds"]=="[0,0][100,100]"',
  ' assert calls[-2]==("shell","rm","-f",p) and checks==2',
  ' return calls',
  'run()',
  'run(status="UI hierarchy dumped to: "+p)',
  'assert not any(c[:2]==("exec-out","cat") for c in run(status="ERROR: idle state unavailable",expect=False))',
  'assert not any(c[:3]==("shell","uiautomator","dump") for c in run(absent=False,expect=False))',
  'run(raw="<hierarchy/>",expect=False)',
  'run(raw="<other/>",expect=False)',
  'run(raw="<hierarchy>",expect=False)',
  'run(raw="x"*2000001,expect=False)',
  'run(raw="<hierarchy>"+"<node/>"*2501+"</hierarchy>",expect=False)',
  'run(cleanup=False,expect=False)',
 ].join('\n');
 const x=spawnSync('python3',['-B','-c',code],{encoding:'utf8',timeout:30000});
 assert.equal(x.status,0,x.stderr);
 const w=readFileSync('tooling/android/guardiao_integrated_release_m157.py','utf8');
 assert.match(w,/candidate.BASE.xml_nodes = fresh.xml_nodes/);
 assert.match(w,/candidate.BASE.xml_nodes = original_nodes/);
 assert.equal([...w.matchAll(/nodes_fn=fresh.xml_nodes/g)].length,2);
});
