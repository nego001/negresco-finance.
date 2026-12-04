import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parse} from './guardiao_contract_differential_m140.mjs';
import {compare} from './guardiao_contract_evidence_m142.mjs';

export const pilotFiles=Object.freeze(["tests/android-apk-ci-permissions.test.mjs","tests/android-signing.test.mjs","tests/android-stable-npm-lock-gate.test.mjs","tests/android-stable-npm-advisory-gate.test.mjs","tests/guardiao_distribution_activation_m161.test.mjs"]);
const root=fileURLToPath(new URL('../../',import.meta.url));
const protectedPaths=['.github/workflows/android-apk.yml','.github/workflows/ota-preview.yml','tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt','tooling/android/fixtures/guardiao-distribution-baseline-m161.yml.txt'];
const snapshot=()=>protectedPaths.map(p=>readFileSync(new URL('../../'+p,import.meta.url)));
export function runPilot(){
  const before=snapshot();
  const result=[];
  try{
    for(const mode of ['baseline','candidate']){
      const child=spawnSync(process.execPath,['--test','--test-reporter=tap',...pilotFiles],{cwd:root,env:{...process.env,R00_HISTORICAL_ANDROID_MODE:mode},encoding:'utf8',timeout:180000,maxBuffer:32*1024*1024});
      if(child.error)throw child.error;
      assert.equal(child.signal,null);
      result.push(parse(child.stdout,child.status));
      assert.deepEqual(snapshot(),before,'protected workflow or fixture changed');
    }
    return {...compare(...result),scope:'pilot-only',files:pilotFiles,fullSuiteCovered:false,approvedForProduction:false,stableReleaseAllowed:false};
  }finally{assert.deepEqual(snapshot(),before,'protected workflow or fixture changed');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    assert.equal(process.argv.length,2);
    const result=runPilot();
    console.log(JSON.stringify(result,null,2));
    if(!result.integrationApproved)process.exitCode=1;
  }catch(e){console.error('BLOCK (R00 PILOT): '+e.message);process.exitCode=1}
}
