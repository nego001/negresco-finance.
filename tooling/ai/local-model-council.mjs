import {runLocalModelCouncil} from '../../packages/agent-core/src/local-model-council-v1.mjs';
const [model]=process.argv.slice(2);
if(!model){console.error('Usage: node tooling/ai/local-model-council.mjs <installed-model-tag>');process.exitCode=2;}
else{
 const v=await runLocalModelCouncil({participants:['finance','goals','gaming'],proposition:'É prudente comprar agora um jogo fictício de 18000 centavos?',facts:[{factId:'budget',description:'Orçamento de lazer fictício disponível: 10000 centavos.'},{factId:'price',description:'Preço hipotético do jogo: 18000 centavos.'},{factId:'reserve',description:'Reserva de emergência não informada.'}],fixtureOnly:true,allowLocalInference:true,maxCouncilMs:600000},{model,port:11434,timeoutMs:120000,maxTokens:768});
 console.log(JSON.stringify(v,null,2));if(v.incomplete||v.status==='COUNCIL_DEADLINE'||v.status==='CANCELLED')process.exitCode=1;
}
