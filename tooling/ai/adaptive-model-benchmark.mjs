import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {runAdaptiveFixtureBenchmark} from '../../packages/agent-core/src/local-model-adaptive-v1.mjs';
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [primary,candidate,out]=process.argv.slice(2);
 if(!primary||!candidate||!out){console.error('Usage: node tooling/ai/adaptive-model-benchmark.mjs <primary> <candidate> <report.json>');process.exitCode=2;}
 else{
  const cfg={port:11434,timeoutMs:90000,maxTokens:512};
  const r=await runAdaptiveFixtureBenchmark({primary:{...cfg,model:primary},candidate:{...cfg,model:candidate},maxEscalations:17,fixtureOnly:true,allowLocalInference:true},AbortSignal.timeout(1320000));
  await writeFile(out,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(r,null,2));if(!r.providerReplies)process.exitCode=1;
 }
}
