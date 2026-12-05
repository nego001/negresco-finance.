import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PINS,REFERENCE,validate} from './r00_workflow_structural_contracts.mjs';
const files={};
for(const path of Object.keys(PINS)){
 const raw=readFileSync(new URL('../../'+path,import.meta.url));
 const sha=createHash('sha1').update(Buffer.from('blob '+raw.length+'\0')).update(raw).digest('hex');
 files[path]={sha,content:raw.toString('utf8')};
}
const report=validate(files,PINS);
console.log(JSON.stringify({...report,referenceCommit:REFERENCE,sourceMode:'local-byte-hashes'},null,2));
if(!report.passed)process.exitCode=1;
