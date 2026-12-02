import {prepareSupervisedModelCouncil} from '../../packages/agent-core/src/supervised-model-coordinator-v1.mjs';
import {createInterface} from 'node:readline/promises';
const [model]=process.argv.slice(2);
if(!model){console.error('Usage: node tooling/ai/supervised-model-coordinator.mjs <installed-model-tag>');process.exitCode=2;}
else{
 const r=prepareSupervisedModelCouncil({question:'planejamento de metas',proposition:'A reserva fictícia cobre a meta?',facts:[{factId:'target',description:'Meta de 60000 centavos.'},{factId:'reserve',description:'Reserva de 30000 centavos.'}],fixtureOnly:true,allowLocalInference:true,maxCouncilMs:600000,approvalWindowMs:120000},{model,port:11434,timeoutMs:120000,maxTokens:768});
 console.log(JSON.stringify(r.plan,null,2));
 const rl=createInterface({input:process.stdin,output:process.stdout});let answer;
 try{answer=await rl.question('Autorizar somente a análise fictícia? Digite SIM: ');}finally{rl.close();}
 const v=await r.execute({planDigest:r.plan.planDigest,approved:answer==='SIM'});
 console.log(JSON.stringify(v,null,2));if(!v.council||v.council.incomplete)process.exitCode=1;
}
