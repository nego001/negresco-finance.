import {runLocalSpecialistFixture} from '../../packages/agent-core/src/local-model-v1.mjs';
const [model,agentId='finance']=process.argv.slice(2);
if(!model){console.error('Usage: node tooling/ai/local-model-smoke.mjs <installed-model-tag> [agent-id]');process.exitCode=2;}
else{
 const v=await runLocalSpecialistFixture({agentId,question:'Quais informações faltam para avaliar uma meta de reserva fictícia?',facts:[{factId:'income',description:'Renda mensal hipotética de R$ 1000.'},{factId:'goal',description:'Meta hipotética de R$ 600.'}],fixtureOnly:true,allowLocalInference:true},{model,port:11434,timeoutMs:120000,maxTokens:512});
 console.log(JSON.stringify(v,null,2));if(v.status!=='UNVERIFIED_MODEL_REPLY')process.exitCode=1;
}
