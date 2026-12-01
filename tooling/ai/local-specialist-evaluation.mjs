import {listSpecialistEvaluationCases,runSpecialistEvaluation} from '../../packages/agent-core/src/local-specialist-evaluation-v1.mjs';
const [model,...selection]=process.argv.slice(2);
if(!model){console.error('Usage: node tooling/ai/local-specialist-evaluation.mjs <installed-model-tag> [agent-id ...]');process.exitCode=2;}
else{
 const agents=selection.length?selection:listSpecialistEvaluationCases().map(c=>c.agentId);
 const v=await runSpecialistEvaluation(agents,{model,port:11434,timeoutMs:120000,maxTokens:768});
 console.log(JSON.stringify(v,null,2));if(v.objectivePassedCount!==v.requestedCount)process.exitCode=1;
}
