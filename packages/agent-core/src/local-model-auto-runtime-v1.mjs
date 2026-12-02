import {observeLocalModelResources,inspectLocalModelInventory,planLocalModelResources} from './local-model-resources-v1.mjs';
import {chooseModelRetention} from './local-model-lifecycle-v1.mjs';
import {deriveHardwarePolicy} from './local-model-pressure-v1.mjs';
import {deriveEnergyPolicy} from './local-model-energy-v1.mjs';
import {deriveGpuPolicy} from './local-model-gpu-v1.mjs';
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const known=['qwen2.5:0.5b','qwen2.5:1.5b','qwen2.5:3b','qwen2.5:7b'];
// The configured model is an explicit operator choice; additional candidates
// are restricted to the reviewed chat-model family, not arbitrary GGUF tags.
export function createAutomaticModelSelector(config,policy={},dependencies={}){
 const cfg={...config},reserveMiB=policy.reserveMiB??2048,maxModelMiB=policy.maxModelMiB??8192;
 check(int(cfg.port,1024,65535)&&typeof cfg.model==='string'&&int(reserveMiB,512,32768)&&int(maxModelMiB,512,32768),'invalid automatic policy');
 const observe=dependencies.observe??observeLocalModelResources,inspect=dependencies.inspect??inspectLocalModelInventory;
 const allowed=new Set([cfg.model,...known]);
 return async function select(taskKind,question,signal){
  const flags={automaticRoutingEnabled:true,capacityGuaranteed:false,qualityVerified:false,financialRecommendationApproved:false,offlineOperationVerified:false};
  const deny=(status,extra={})=>({config:null,routing:{status,model:null,...extra,...flags}});
  if(signal?.aborted)return deny('CANCELLED');
  let resources,inventory,energyObservation=null,gpuObservation=null;
  try{[resources,inventory,energyObservation,gpuObservation]=await Promise.all([observe(),inspect(cfg.port,signal),dependencies.observeEnergy?Promise.resolve().then(()=>dependencies.observeEnergy()).catch(()=>null):Promise.resolve(null),dependencies.observeGpu?Promise.resolve().then(()=>dependencies.observeGpu()).catch(()=>null):Promise.resolve(null)]);}catch{return deny('RESOURCE_OBSERVATION_FAILED');}
  if(signal?.aborted)return deny('CANCELLED');
  if(inventory?.status!=='INVENTORY_REPORTED')return deny('INVENTORY_UNAVAILABLE');
  const filtered={...inventory,models:inventory.models.filter(m=>allowed.has(m.model))};
  const hardware=policy.adaptiveHardware===true?deriveHardwarePolicy(resources,{reserveMiB,maxModelMiB,maxTokens:cfg.maxTokens}):null;
  const energy=policy.adaptiveEnergy===true?deriveEnergyPolicy(energyObservation,hardware?.maxTokens??cfg.maxTokens):null;
  if(energy?.criticalReason)return deny('ENERGY_PREFLIGHT_BLOCKED',{energy});
  const gpu=policy.adaptiveGpu===true?deriveGpuPolicy(gpuObservation,energy?.maxTokens??hardware?.maxTokens??cfg.maxTokens):null;
  const plan=planLocalModelResources({taskKind,question,reserveMiB:hardware?.reserveMiB??reserveMiB,maxModelMiB:hardware?.maxModelMiB??maxModelMiB,fixtureOnly:true},resources,filtered);
  if(!plan.suggestedModel)return deny('NO_MODEL_WITHIN_ESTIMATE',{budgetBytes:plan.budgetBytes,...(hardware?{hardware}:{})});
  const m=energy?.preferSmallModel||gpu?.preferSmallModel?plan.models.find(m=>m.eligible):plan.models.find(m=>m.model===plan.suggestedModel);
  const lifecycle=chooseModelRetention(taskKind,plan.budgetBytes,m.estimatedMemoryBytes);
  if(energy?.keepAliveZero||gpu?.keepAliveZero)lifecycle.keepAliveSeconds=0;
  return {config:{...cfg,model:m.model,maxTokens:gpu?.maxTokens??energy?.maxTokens??hardware?.maxTokens??cfg.maxTokens,keepAliveSeconds:lifecycle.keepAliveSeconds,...(gpu?.requestedBackend==='CPU_ONLY'?{gpuMode:'CPU_ONLY'}:{})},routing:{status:'AUTOMATIC_MODEL_SELECTED',model:m.model,reportedDigest:m.digest,budgetBytes:plan.budgetBytes,estimatedMemoryBytes:m.estimatedMemoryBytes,complexity:plan.complexity,lifecycle,...(hardware?{hardware}:{}),...(energy?{energy}:{}),...(gpu?{gpu}:{}),...flags}};
 };
}
