import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {propose} from '../../tooling/android/guardiao_distribution_route_m159.mjs';

const baseline=new URL('../../tooling/android/fixtures/guardiao-distribution-baseline-m161.yml.txt',import.meta.url);
const candidate=new URL('../../tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt',import.meta.url);
const gitBlob=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');

export function readHistoricalAndroidWorkflow(mode=process.env.R00_HISTORICAL_ANDROID_MODE??'candidate'){
  assert.ok(mode==='baseline'||mode==='candidate','unrecognized historical fixture mode');
  const b=readFileSync(baseline), c=readFileSync(candidate);
  assert.equal(gitBlob(b),'0b726cac68512baa4945f6b189acae57984e7f57','baseline fixture drift');
  assert.equal(gitBlob(c),'10e4c4ffca38f036b636a9bd96311ae3637c7210','candidate fixture drift');
  assert.equal(propose(b.toString('utf8')),c.toString('utf8'),'candidate differs from exact historical proposal');
  return (mode==='baseline'?b:c).toString('utf8');
}
