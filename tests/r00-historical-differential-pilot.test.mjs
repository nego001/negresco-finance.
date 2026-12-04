import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readHistoricalAndroidWorkflow} from './helpers/r00_historical_android_workflow.mjs';
import {pilotFiles} from '../tooling/android/r00_historical_differential_pilot.mjs';
import {verifyDistributionRoute} from './helpers/guardiao_distribution_contract_m160.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));

test('R00 historical selector accepts only two pinned inert fixtures',()=>{
 const before=[read('.github/workflows/android-apk.yml'),read('.github/workflows/ota-preview.yml')];
 const b=readHistoricalAndroidWorkflow('baseline'),c=readHistoricalAndroidWorkflow('candidate');
 assert.notEqual(b,c);
 assert.equal(verifyDistributionRoute(b),'historical');
 assert.equal(verifyDistributionRoute(c),'reviewed-proposal');
 for(const mode of ['','../../.github/workflows/android-apk.yml','active','unknown',null])assert.throws(()=>readHistoricalAndroidWorkflow(mode));
 assert.deepEqual([read('.github/workflows/android-apk.yml'),read('.github/workflows/ota-preview.yml')],before);
});

test('R00 differential pilot inventory is explicit and each file uses historical selector',()=>{
 assert.equal(pilotFiles.length,42);
 assert.equal(new Set(pilotFiles).size,42);
 for(const p of pilotFiles){
  assert.match(p,/^tests\/[a-z0-9_-]+\.test\.mjs$/);
  assert.match(read(p).toString('utf8'),/readHistoricalAndroidWorkflow\(\)/);
 }
});
