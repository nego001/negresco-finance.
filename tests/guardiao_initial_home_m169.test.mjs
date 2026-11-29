import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
test('M169 initial Home recovery requires two exact observations, original lookup and stable foreground PID',()=>{
  const lines=[
    'import sys',
    "sys.path.insert(0,'tooling/android')",
    'import guardiao_initial_home_m169 as m',
    "n={'package':m.BASE.PACKAGE,'enabled':'true','class':'android.widget.TextView','text':'Seu universo,\\nsuas escolhas.','bounds':'[20,100][300,200]'}",
    "assert m.banner_category([n],400,800)=='banner-exact'",
    "assert m.banner_category([n,dict(n)],400,800)=='banner-ambiguous'",
    "assert m.banner_category([{**n,'package':'other'}],400,800)=='banner-absent'",
    "assert m.banner_category([{**n,'bounds':'[20,100][20,200]'}],400,800)=='banner-bounds-unconfirmed'",
    "env={'appProcessAlive':True,'foregroundCategory':'negresco-app'}",
    'def run(snapshots,layouts,expected, result=n, pid=lambda:"123", environment=lambda:env):',
    ' calls=[]; ns=iter(snapshots); gs=iter(layouts)',
    ' def original(*args,**kwargs):',
    "  assert args==('Seu universo',) and kwargs==dict(retries=1,scroll=False,enabled=False)",
    '  calls.append(1); return result',
    ' try:',
    '  actual=m.recover_initial_home(original,pid_fn=pid,environment_fn=environment,nodes_fn=lambda:next(ns),size_fn=lambda:(400,800),geometry_fn=lambda *a:next(gs),pause=lambda _:None)',
    ' except RuntimeError: actual=None',
    ' assert actual==expected,(actual,expected)',
    ' return len(calls)',
    'P=m.geometry.PASS',
    "assert run([[],[n],[n]],['home-not-bounded',P,P],n)==1",
    'assert run([[n],[],[n],[],[n]],[P]*5,None)==0',
    "assert run([[n]]*5,['home-not-bounded']*5,None)==0",
    'assert run([[n],[n]],[P,P],None,result={})==1',
    'assert run([],[],None,pid=lambda:None)==0',
    "assert run([],[],None,environment=lambda:{**env,'foregroundCategory':'system-ui'})==0",
    'pids=iter(["123","123","456"])',
    'assert run([[n]],[P],None,pid=lambda:next(pids))==0',
  ].join('\n');
  const x=spawnSync('python3',['-B','-c',lines],{encoding:'utf8',timeout:30000});
  assert.equal(x.status,0,x.stderr);
  const wrapper=readFileSync('tooling/android/guardiao_integrated_release_m157.py','utf8');
  assert.match(wrapper,/if needle == "Seu universo" and not initial_home_seen:/);
  assert.match(wrapper,/return startup.recover_initial_home\(original_wait, enabled=enabled, nodes_fn=fresh\.xml_nodes\)/);
  assert.match(wrapper,/scoped\.run\(\)/);
});
