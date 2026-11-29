import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
test('M157 exact chooser target rejects wrong package, ambiguous, disabled, invalid and overlapping targets',()=>{const py=['import sys',"sys.path.insert(0,'tooling/android')",'import guardiao_api35_chooser_m157 as m',"p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]'}","n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,350][280,410]','_tap_bounds':p['bounds']}","assert m.inspect([p,n],400,800)[0]=='target-exact'","assert m.inspect([p,{**n,'package':'evil'}],400,800)[0]=='target-not-observed'","assert m.inspect([p,{**n,'enabled':'false'}],400,800)[0]=='target-disabled'","assert m.inspect([p,n,{**n,'_tap_bounds':'[0,0][100,100]'}],400,800)[0]=='target-ambiguous'","assert m.inspect([p,n,{**p,'bounds':'[110,340][290,420]','_tap_bounds':'[110,340][290,420]'}],400,800)[0]=='target-overlapped'","assert m.inspect([n],400,800)[0]=='target-parent-unconfirmed'","assert m.inspect([{'package':p['package'],'enabled':'true','scrollable':'true','bounds':'[0,200][400,700]'}],400,800)[2]==(0,200,400,700)","assert m.inspect([],400,800)[2] is None"].join('\n');const x=spawnSync('python3',['-c',py],{encoding:'utf8',timeout:30000});assert.equal(x.status,0,x.stderr)});
test('M157 leaves actual receipt and PID proof unchanged, wraps only exact chooser lookup and restores original',()=>{const p=readFileSync('tooling/android/guardiao_integrated_release_m157.py','utf8');assert.match(p,/if needle == chooser.LABEL:/);assert.match(p,/return chooser.find_receiver\(\)/);assert.match(p,/candidate.BASE.wait_visible = original_wait/);assert.match(p,/scoped.run\(\)/);const w=readFileSync('.github/workflows/guardiao-integrated-release-m157.yml','utf8');assert.match(w,/api-level: 35/);assert.doesNotMatch(w,/upload-artifact|secrets\.|contents: write|workflow_dispatch:|gh release/);});

// M162: distinct exact labels require one wholly safe group and a verified off-band group.
test('M162 duplicate chooser groups are only resolved with unique fully in-band label and verified off-band geometry',()=>{const py=['import sys',"sys.path.insert(0,'tooling/android')",'import guardiao_api35_chooser_m157 as m',"p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]'}","n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,350][280,410]','_tap_bounds':p['bounds']}","q={**p,'bounds':'[100,20][300,90]','_tap_bounds':'[100,20][300,90]'}","z={**n,'bounds':'[120,30][280,60]','_tap_bounds':q['bounds']}","assert m.inspect([p,n,q,z],400,800)[:2]==('target-exact',n)","assert m.inspect([p,n,z],400,800)[0]=='target-ambiguous'","assert m.inspect([p,n,q,{**z,'enabled':'false'}],400,800)[0]=='target-disabled'","assert m.inspect([p,n,q,{**z,'bounds':'[120,30][280,120]'}],400,800)[0]=='target-ambiguous'","r={**p,'bounds':'[100,520][300,650]','_tap_bounds':'[100,520][300,650]'}","s={**n,'bounds':'[120,550][280,590]','_tap_bounds':r['bounds']}","assert m.inspect([p,n,r,s],400,800)[0]=='target-ambiguous'","o={**p,'bounds':'[110,340][290,420]','_tap_bounds':'[110,340][290,420]'}","assert m.inspect([p,n,q,z,o],400,800)[0]=='target-overlapped'","assert m.inspect([p,n,q,z,{**n,'bounds':'[130,360][270,400]'}],400,800)[0]=='target-label-ambiguous'"].join('\n');const x=spawnSync('python3',['-c',py],{encoding:'utf8',timeout:30000});assert.equal(x.status,0,x.stderr)});

// M165 records only a fixed reason and preserves the original denial tuple.
test('M165 API35 ambiguity detail distinguishes parent, label and safe-band failures without granting a target',()=>{const py=['import sys',"sys.path.insert(0,'tooling/android')",'import guardiao_api35_chooser_m157 as m',"p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]'}","n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,350][280,410]','_tap_bounds':p['bounds']}","q={**p,'bounds':'[100,20][300,150]','_tap_bounds':'[100,20][300,150]'}","z={**n,'bounds':'[120,30][280,60]','_tap_bounds':q['bounds']}","def check(nodes,reason):"," seen=[]"," assert m.inspect(nodes,400,800,on_ambiguity=seen.append)==('target-ambiguous',None,None)"," assert seen==[reason], seen","check([p,n,{**z,'_tap_bounds':'bad'}],'invalid-parent-bounds')","check([p,n,z],'missing-clickable-parent')","check([p,n,q,{**q},z],'duplicate-clickable-parent')","check([p,n,q,{**z,'bounds':'bad'}],'invalid-label-bounds')","check([p,n,q,{**z,'bounds':'[90,30][280,60]'}],'label-outside-parent')","check([p,n,q,{**z,'bounds':'[120,30][280,120]'}],'partial-or-mixed-band')","r={**p,'bounds':'[100,520][300,650]','_tap_bounds':'[100,520][300,650]'}","s={**n,'bounds':'[120,550][280,590]','_tap_bounds':r['bounds']}","check([p,n,r,s],'multiple-in-band-groups')","u={**p,'bounds':'[100,710][300,780]','_tap_bounds':'[100,710][300,780]'}","v={**n,'bounds':'[120,720][280,750]','_tap_bounds':u['bounds']}","check([q,z,u,v],'no-in-band-group')","tiny={**p,'bounds':'[100,20][110,90]','_tap_bounds':'[100,20][110,90]'}","t={**z,'bounds':'[101,30][109,60]','_tap_bounds':tiny['bounds']}","check([p,n,tiny,t],'unsafe-parent-size')","seen=[]","assert m.inspect([p,n,q,z],400,800,on_ambiguity=seen.append)[:2]==('target-exact',n)","assert seen==[]"].join('\n');const x=spawnSync('python3',['-c',py],{encoding:'utf8',timeout:30000});assert.equal(x.status,0,x.stderr)});

test('M167 geometry helper retained; M177 duplicate observations are passive',()=>{
  const py=[
    'import sys',
    "sys.path.insert(0,'tooling/android')",
    'import guardiao_api35_chooser_m157 as m',
    "p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]'}",
    "n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,350][280,410]','_tap_bounds':p['bounds']}",
    "q={**p,'bounds':'[100,520][300,650]','_tap_bounds':'[100,520][300,650]'}",
    "z={**n,'bounds':'[120,550][280,590]','_tap_bounds':q['bounds']}",
    "r={'package':p['package'],'enabled':'true','scrollable':'true','bounds':'[0,200][400,700]'}",
    'dup=[p,n,q,z,r]; exact=[p,n,r]',
    "assert m.ambiguity_scroll_region(dup,400,800,'multiple-in-band-groups')==(0,200,400,700)",
    "assert m.ambiguity_scroll_region(dup+[dict(r)],400,800,'multiple-in-band-groups') is None",
    "assert m.ambiguity_scroll_region(dup,400,800,'missing-clickable-parent') is None",
    "assert m.inspect(dup,400,800)==('target-ambiguous',None,None)",
    'm.receiver_registered=lambda:True',
    'm.base.chooser_present=lambda:True',
    'm.base.screen_size=lambda:(400,800)',
    'm.time.sleep=lambda _:None',
    'def exercise(snapshots,expected,max_swipes):',
    ' calls=[]; it=iter(snapshots)',
    ' m.base.xml_nodes=lambda:next(it)',
    ' def adb(*args,**kwargs):',
    "  if args[:3]==('shell','getprop','ro.build.version.sdk'): return '35'",
    "  assert args[:3]==('shell','input','swipe'),args",
    '  calls.append(args); return ""',
    ' m.base.adb=adb',
    ' try: result=m.find_receiver()',
    ' except RuntimeError: result=None',
    ' assert result==expected,(result,expected)',
    ' assert len(calls)==max_swipes,calls',
    ' for call in calls:',
    '  x0,y0,x1,y1=map(int,call[3:7])',
    '  assert 0<x0==x1<400 and 200<y0<700 and 200<y1<700',
    ' return calls',
    'exercise([dup,exact,exact],n,0)',
    'exercise([dup]*12,None,0)',
    'assert m.inspect(dup,400,800)[0]=="target-ambiguous"',
    'exercise([dup+[dict(r)]]*12,None,0)',
    'exercise([[p,n,z,r]],None,0)',
    'exercise([[r]]+[dup]*11,None,1)',
    'exercise([exact,dup,exact,exact],n,0)',
  ].join('\n');
  const x=spawnSync('python3',['-B','-c',py],{encoding:'utf8',timeout:30000});
  assert.equal(x.status,0,x.stderr);
});

test('M168 measured geometry retained; M177 runtime retires measured gestures',()=>{
  const code=[
    'import sys',
    "sys.path.insert(0,'tooling/android')",
    'import guardiao_api35_chooser_m157 as m',
    "p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]'}",
    "n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,350][280,410]','_tap_bounds':p['bounds']}",
    "q={**p,'bounds':'[100,520][300,650]','_tap_bounds':'[100,520][300,650]'}",
    "z={**n,'bounds':'[120,550][280,590]','_tap_bounds':q['bounds']}",
    "r={'package':p['package'],'enabled':'true','scrollable':'true','bounds':'[0,100][400,790]'}",
    "lo={**p,'bounds':'[100,690][300,790]','_tap_bounds':'[100,690][300,790]'}",
    "ln={**n,'bounds':'[120,730][280,760]','_tap_bounds':lo['bounds']}",
    "hi={**p,'bounds':'[100,10][300,100]','_tap_bounds':'[100,10][300,100]'}",
    "hn={**n,'bounds':'[120,20][280,60]','_tap_bounds':hi['bounds']}",
    'region=(0,100,400,790); off=[lo,ln,r]; dup=[p,n,q,z,r]; exact=[p,n,r]',
    'g=m.final_band_recovery(off,400,800,region)',
    'assert g is not None and g[1]>g[3]',
    'g=m.final_band_recovery([hi,hn,r],400,800,region)',
    'assert g is not None and g[1]<g[3]',
    'assert m.final_band_recovery(off+[dict(r)],400,800,region) is None',
    'assert m.final_band_recovery([ln,r],400,800,region) is None',
    'assert m.final_band_recovery(off+[p,n],400,800,region) is None',
    'assert m.final_band_recovery(exact,400,800,region) is None',
    'assert m.final_band_recovery(off,400,800,(0,100,400,780)) is None',
    'm.receiver_registered=lambda:True',
    'm.base.chooser_present=lambda:True',
    'm.base.screen_size=lambda:(400,800)',
    'm.time.sleep=lambda _:None',
    'def exercise(snapshots,expected,count):',
    ' calls=[]; it=iter(snapshots)',
    ' m.base.xml_nodes=lambda:next(it)',
    ' def adb(*args,**kwargs):',
    "  if args[:3]==('shell','getprop','ro.build.version.sdk'): return '35'",
    "  assert args[:3]==('shell','input','swipe'),args",
    '  calls.append(args); return ""',
    ' m.base.adb=adb',
    ' try: result=m.find_receiver()',
    ' except RuntimeError: result=None',
    ' assert result==expected,(result,expected)',
    ' assert len(calls)==count,calls',
    ' assert all(c[-1]=="300" for c in calls)',
    ' for c in calls:',
    '  x0,y0,x1,y1=map(int,c[3:7])',
    '  assert 0<x0==x1<400 and 100<y0<790 and 100<y1<790',
    'exercise([off,dup,dup,off,exact,exact],n,1)',
    'exercise([off,dup,dup]+[off]*9,None,1)',
    'exercise([off,dup,dup,off,exact]+[off]*7,None,1)',
    'exercise([off]+[dup]*11,None,1)',
  ].join('\n');
  const x=spawnSync('python3',['-B','-c',code],{encoding:'utf8',timeout:30000});
  assert.equal(x.status,0,x.stderr);
});

test('M171 passive post-gesture foreground recovery has bounded observations and no input actions',()=>{
 const code=[
  'import sys,io,contextlib',
  "sys.path.insert(0,'tooling/android')",
  'import guardiao_api35_chooser_m157 as m',
  'm.time.sleep=lambda _:None',
  'def run(envs,visible,expected,count):',
  ' e=iter(envs); v=iter(visible); calls=[]',
  ' def env(): calls.append(1); return next(e)',
  ' m.base.safe_environment_summary=env',
  ' m.base.chooser_present=lambda:next(v)',
  ' def forbidden(*a,**k): raise AssertionError("input or restart forbidden")',
  ' m.base.adb=forbidden',
  ' out=io.StringIO()',
  ' with contextlib.redirect_stdout(out): actual=m.observe_final_foreground_loss()',
  ' assert actual is expected and len(calls)==count',
  ' assert "private-value" not in out.getvalue()',
  ' return out.getvalue()',
  'app={"appProcessAlive":True,"foregroundCategory":"negresco-app"}',
  'chooser={"appProcessAlive":True,"foregroundCategory":"system-chooser"}',
  'dead={"appProcessAlive":False,"foregroundCategory":"system-chooser"}',
  'assert "re-observed" in run([app,chooser],[True],True,2)',
  'assert "re-observed" not in run([app]*3,[],False,3)',
  'run([chooser]*3,[False]*3,False,3)',
  'run([dead],[],False,1)',
  'run([{"appProcessAlive":True,"foregroundCategory":"private-value"}]*3,[],False,3)',
 ].join('\n');
 const x=spawnSync('python3',['-B','-c',code],{encoding:'utf8',timeout:30000});
 assert.equal(x.status,0,x.stderr);
 const p=readFileSync('tooling/android/guardiao_api35_chooser_m157.py','utf8');
 assert.match(p,/if scrolls and not foreground_recheck_used:/);
 assert.match(p,/foreground_recheck_used=True/);
 assert.match(p,/if observe_final_foreground_loss\(\):/);
});

test('M173 geometry checks retained; M177 uses conventional discovery',()=>{
 const code=[
  'import sys',
  "sys.path.insert(0,'tooling/android')",
  'import guardiao_api35_chooser_m157 as m',
  "p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,690][300,790]','_tap_bounds':'[100,690][300,790]'}",
  "n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,730][280,760]','_tap_bounds':p['bounds']}",
  "r={'package':p['package'],'enabled':'true','scrollable':'true','bounds':'[0,100][400,790]'}",
  "q={**p,'bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]'}",
  "z={**n,'bounds':'[120,350][280,410]','_tap_bounds':q['bounds']}",
  "u={**p,'bounds':'[100,10][300,100]','_tap_bounds':'[100,10][300,100]'}",
  "v={**n,'bounds':'[120,20][280,60]','_tap_bounds':u['bounds']}",
  'region=(0,100,400,790); off=[p,n,r]; exact=[q,z,r]',
  'reason,g=m.upward_measured_recovery(off,400,800,region)',
  'assert reason=="upward-measured" and g[1]>g[3]',
  'assert m.upward_measured_recovery([u,v,r],400,800,region)==("downward-disallowed",None)',
  "s={**r,'bounds':'[0,100][400,740]'}",
  'assert m.upward_measured_recovery([p,n,s],400,800,(0,100,400,740))==("label-outside-scroll-region",None)',
  'assert m.upward_measured_recovery(off+[dict(r)],400,800,region)==("geometry-unconfirmed",None)',
  'm.receiver_registered=lambda:True',
  'm.base.chooser_present=lambda:True',
  'm.base.screen_size=lambda:(400,800)',
  'm.time.sleep=lambda _:None',
  'it=iter([off,exact,exact]); calls=[]',
  'm.base.xml_nodes=lambda:next(it)',
  'def adb(*args,**kwargs):',
  " if args[:3]==('shell','getprop','ro.build.version.sdk'): return '35'",
  " assert args[:3]==('shell','input','swipe'),args",
  ' calls.append(args); return ""',
  'm.base.adb=adb',
  'assert m.find_receiver()==z',
  'assert len(calls)==1 and calls[0][-1]=="300"',
  'assert int(calls[0][4])>int(calls[0][6])',
 ].join('\n');
 const x=spawnSync('python3',['-B','-c',code],{encoding:'utf8',timeout:30000});
 assert.equal(x.status,0,x.stderr);
});

test('M177 structural categories exclude raw values and live path contains only conventional discovery',()=>{
 const code=[
  'import sys',
  "sys.path.insert(0,'tooling/android')",
  'import guardiao_api35_chooser_m157 as m',
  "p={'package':'com.android.intentresolver','clickable':'true','enabled':'true','bounds':'[100,300][300,500]','_tap_bounds':'[100,300][300,500]','resource-id':'android:id/chooser_row_text_option'}",
  "n={'package':p['package'],'enabled':'true','text':m.LABEL,'bounds':'[120,350][280,410]','_tap_bounds':p['bounds'],'resource-id':'android:id/text1'}",
  "q={**p,'bounds':'[100,700][300,790]','_tap_bounds':'[100,700][300,790]','resource-id':'android:id/private-value'}",
  "z={**n,'bounds':'[120,730][280,760]','_tap_bounds':q['bounds']}",
  "r={'package':p['package'],'enabled':'true','scrollable':'true','bounds':'[0,200][400,790]','resource-id':'com.android.intentresolver:id/chooser_grid'}",
  'c=m.structural_categories([p,n,q,z,r],400,800)',
  'assert set(c)=={"label-groups-multiple","label-resource-text1","parent-resource-other","parent-resource-row-text","scroll-resource-chooser-grid","label-band-below","label-band-inside"}',
  'assert "private-value" not in str(c)',
  'assert m.structural_categories(None,400,800)==("invalid-snapshot",)',
 ].join('\n');
 const x=spawnSync('python3',['-B','-c',code],{encoding:'utf8',timeout:30000});
 assert.equal(x.status,0,x.stderr);
 const live=readFileSync('tooling/android/guardiao_api35_chooser_m157.py','utf8').split('def find_receiver():')[1];
 assert.doesNotMatch(live,/final_band_recovery\(|upward_measured_recovery\(|"500"|"650"/);
 assert.equal([...live.matchAll(/"input","swipe"/g)].length,1);
});
