import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
test('M174 startup diagnostics classify PID-scoped fixed markers and UI without exposing raw values',()=>{
 const code=[
  'import sys,io,contextlib',
  "sys.path.insert(0,'tooling/android')",
  'import guardiao_startup_diagnostic_m174 as m',
  'raw="E/ReactNativeJS( 123): private-value JavascriptException\\nE/AndroidRuntime( 456): FATAL EXCEPTION\\nI/ReactNative(123): private-value"',
  'assert m.classify_log(raw,"123")==("rn-js-exception","rn-error-tag")',
  'assert m.classify_log(raw,"456")==("android-fatal",)',
  'assert m.classify_log(raw,"789")==("no-matching-log-lines",)',
  'assert m.classify_log("a"*512001,"123")==("log-unavailable",)',
  'assert m.classify_log(raw,"123;bad")==("log-unavailable",)',
  'n={"package":m.BASE.PACKAGE,"class":"android.widget.FrameLayout"}',
  'assert m.classify_ui([n])=="app-container-without-text"',
  'assert m.classify_ui([{**n,"class":"android.widget.TextView","text":"private-value"}])=="app-text-without-tabs"',
  'assert m.classify_ui([{**n,"class":"android.webkit.WebView"}])=="app-webview-present"',
  'assert m.classify_ui([{**n,"text":label} for label in m.HOME_LABELS])=="three-tab-labels-present"',
  'assert m.classify_ui([{**n,"package":"other"}])=="no-app-owned-node"',
  'calls=[]',
  'def adb(*args,**kw):',
  ' calls.append(args)',
  ' assert args==("shell","logcat","-d","--pid=123","-t","300","-v","brief")',
  ' assert kw=={"timeout":15}',
  ' return raw',
  'out=io.StringIO()',
  'with contextlib.redirect_stdout(out): m.emit(pid_fn=lambda:"123",nodes_fn=lambda:[n],adb_fn=adb)',
  'assert len(calls)==1 and "rn-js-exception" in out.getvalue()',
  'assert "private-value" not in out.getvalue() and "123" not in out.getvalue() and "android-fatal" not in out.getvalue()',
  'pids=iter(["123","456"]); out=io.StringIO()',
  'with contextlib.redirect_stdout(out): m.emit(pid_fn=lambda:next(pids),nodes_fn=lambda:[n],adb_fn=adb)',
  'assert "PID changed" in out.getvalue() and "rn-js-exception" not in out.getvalue()',
 ].join('\n');
 const x=spawnSync('python3',['-B','-c',code],{encoding:'utf8',timeout:30000});
 assert.equal(x.status,0,x.stderr);
 const w=readFileSync('tooling/android/guardiao_integrated_release_m157.py','utf8');
 assert.match(w,/startup_diagnostic\.emit\(nodes_fn=fresh\.xml_nodes\)\n                    raise/);
});
