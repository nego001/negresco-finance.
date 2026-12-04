import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parse} from './guardiao_contract_differential_m140.mjs';
import {compare} from './guardiao_contract_evidence_m142.mjs';

export const pilotFiles=Object.freeze(["tests/android-apk-backup-resource-pins.test.mjs","tests/android-apk-ci-permissions.test.mjs","tests/android-cleartext-network-policy.test.mjs","tests/android-compiled-backup-policy.test.mjs","tests/android-compiled-network-policy.test.mjs","tests/android-compiled-ota-manifest.test.mjs","tests/android-compiled-ota-runtime.test.mjs","tests/android-downloaded-apk-runtime-rehearsal.test.mjs","tests/android-downloaded-expo-config-consistency.test.mjs","tests/android-downloaded-preview-ota-isolation.test.mjs","tests/android-draft-release-atomicity.test.mjs","tests/android-draft-rest-crosscheck.test.mjs","tests/android-explicit-release-tag.test.mjs","tests/android-generated-ota-manifest.test.mjs","tests/android-immutable-release-policy.test.mjs","tests/android-no-debug-signed-publication.test.mjs","tests/android-npm-lock-review-artifact.test.mjs","tests/android-ota-release-signing.test.mjs","tests/android-ota-runtime-override-firewall.test.mjs","tests/android-ota-runtime-string-lock.test.mjs","tests/android-postpublish-immutable-audit.test.mjs","tests/android-publish-apk-identity.test.mjs","tests/android-publish-apk-manifest-security.test.mjs","tests/android-publish-artifact-reverification.test.mjs","tests/android-publish-compiled-backup-xml.test.mjs","tests/android-publish-compiled-network-xml.test.mjs","tests/android-publish-compiled-ota-policy.test.mjs","tests/android-publisher-backup-resource-gate.test.mjs","tests/android-publisher-ota-runtime-proof.test.mjs","tests/android-readonly-release-policy-credential.test.mjs","tests/android-release-apk-debug-surface.test.mjs","tests/android-release-bundle-consistency.test.mjs","tests/android-release-collision-preflight.test.mjs","tests/android-release-provenance.test.mjs","tests/android-rest-authoritative-assets.test.mjs","tests/android-signing.test.mjs","tests/android-stable-npm-advisory-gate.test.mjs","tests/android-stable-npm-lock-gate.test.mjs","tests/android-strict-sha256-manifest.test.mjs","tests/android-upgrade-313-preflight.test.mjs","tests/guardiao_distribution_activation_m161.test.mjs","tests/mobile-baseline.test.mjs"]);
const root=fileURLToPath(new URL('../../',import.meta.url));
const protectedPaths=['.github/workflows/android-apk.yml','.github/workflows/ota-preview.yml','tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt','tooling/android/fixtures/guardiao-distribution-baseline-m161.yml.txt'];
const snapshot=()=>protectedPaths.map(p=>readFileSync(new URL('../../'+p,import.meta.url)));
export function runPilot(){
  const before=snapshot();
  const result=[];
  try{
    for(const mode of ['baseline','candidate']){
      const child=spawnSync(process.execPath,['--test','--test-reporter=tap',...pilotFiles],{cwd:root,env:{...process.env,R00_HISTORICAL_ANDROID_MODE:mode},encoding:'utf8',timeout:600000,maxBuffer:64*1024*1024});
      if(child.error)throw child.error;
      assert.equal(child.signal,null);
      result.push(parse(child.stdout,child.status));
      assert.deepEqual(snapshot(),before,'protected workflow or fixture changed');
    }
    return {...compare(...result),scope:'42-known-historical-contract-files',files:pilotFiles,fullSuiteCovered:false,approvedForProduction:false,stableReleaseAllowed:false};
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
