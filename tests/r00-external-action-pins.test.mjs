import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const record=JSON.parse(read('docs/security/r00_31d1_external_action_pins.json'));
const expected=Object.freeze({
  "actions/checkout": "11d5960a326750d5838078e36cf38b85af677262",
  "actions/setup-node": "49933ea5288caeca8642d1e84afbd3f7d6820020",
  "actions/setup-java": "b6effb05e454b25005698d916606bdc6ffcbf961",
  "gradle/actions/setup-gradle": "ed408507eac070d1f99cc633dbcf757c94c7933a",
  "actions/upload-artifact": "ea165f8d65b6e75b540449e92b4886f43607fa02",
  "reactivecircus/android-emulator-runner": "a421e43855164a8197daf9d8d40fe71c6996bb0d"
});
test('R00 action pins remain immutable and unapproved',()=>{
 assert.equal(record.status,'HOLD');
 assert.equal(record.actions.length,6);
 assert.deepEqual(Object.fromEntries(record.actions.map(a=>[a.name,a.sha])),expected);
 for(const a of record.actions) assert.equal(a.reviewStatus,'PENDING');
 assert.ok(record.actions.find(a=>a.name==='actions/setup-java').predecessor.blockers.some(s=>s.includes('deprecated')));
 assert.equal(record.actions.find(a=>a.name==='reactivecircus/android-emulator-runner').githubCommitSignatureVerified,false);
});
for(const name of ['ci','mobile-check']) test('R00 '+name+' uses only pinned inventory',()=>{
 const text=read('tooling/android/fixtures/r00-ci-hardening/'+name+'.candidate.yml.txt');
 const matches=[...text.matchAll(/uses:\s*([^\s@]+)@([^\s]+)/g)];
 assert.equal(matches.length,record.replacements[name].total);
 for(const m of matches){assert.match(m[2],/^[a-f0-9]{40}$/);assert.equal(m[2],expected[m[1]]);}
 const active=read('.github/workflows/'+name+'.yml');
 if(name==='ci'){
  const qualified=read('tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt');
  assert.equal(active,qualified);
  const activeMatches=[...active.matchAll(/uses:\s*([^\s@]+)@([^\s]+)/g)];
  assert.equal(activeMatches.length,record.replacements.ci.total);
  for(const m of activeMatches){assert.match(m[2],/^[a-f0-9]{40}$/);assert.equal(m[2],expected[m[1]]);}
  assert.equal((active.match(/^\s{4}if: \$\{\{ false \}\}$/gm)||[]).length,4);
  assert.doesNotMatch(active,/contents:\s*write|secrets\.|gh release|eas update|assembleRelease/);
 }else{
  assert.doesNotMatch(active,/uses:|npm |gradle|upload-artifact/);
  assert.match(active,/exit 1/);
 }
});
