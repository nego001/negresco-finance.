import {observeLocalModelResources} from './local-model-resources-v1.mjs';
import {deriveEnergyPolicy} from './local-model-energy-v1.mjs';
import {deriveGpuPolicy} from './local-model-gpu-v1.mjs';
const M=1048576;
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
function valid(r){return r&&int(r.totalBytes,1,Number.MAX_SAFE_INTEGER)&&int(r.availableBytes,0,r.totalBytes)&&int(r.logicalCpuCount,1,4096);}
export function deriveHardwarePolicy(resources,{reserveMiB=2048,maxModelMiB=8192,maxTokens=768}={}){
 check(valid(resources)&&int(reserveMiB,512,32768)&&int(maxModelMiB,512,32768)&&int(maxTokens,16,1024),'invalid hardware policy');
 const totalMiB=Math.floor(resources.totalBytes/M);
 // Preserve configured limits, scaling down on constrained devices.
 const reserve=Math.max(512,Math.min(reserveMiB,Math.floor(totalMiB/4)));
 const cap=Math.max(512,Math.min(maxModelMiB,Math.floor(totalMiB*0.6)));
 const tokenCap=Math.min(maxTokens,resources.logicalCpuCount<=2?256:resources.logicalCpuCount<=4?512:1024);
 return {reserveMiB:reserve,maxModelMiB:cap,maxTokens:tokenCap,criticalAvailableBytes:Math.max(256,Math.floor(reserve/2))*M,logicalCpuCount:resources.logicalCpuCount,heuristicOnly:true};
}
export function createResourcePressureMonitor({observe=observeLocalModelResources,intervalMs=2000,consecutiveSamples=2,policy={},observeEnergy=null,observeGpu=null}={}){
 check(typeof observe==='function'&&(observeEnergy===null||typeof observeEnergy==='function')&&(observeGpu===null||typeof observeGpu==='function')&&int(intervalMs,10,60000)&&int(consecutiveSamples,2,10),'invalid monitor');
 let current={active:false,status:'IDLE',samples:0,consecutiveCritical:0,consecutiveUnavailable:0,consecutiveThermal:0,consecutiveBattery:0,lastSample:null,stopReason:null};
 const flags={sampleIntervalMs:intervalMs,requiredConsecutiveSamples:consecutiveSamples,hostObservationOnly:true,providerStoppedVerified:false,capacityGuaranteed:false};
 const read=()=>({...structuredClone(current),...flags});
 async function run(controller,task){
  check(controller instanceof AbortController&&typeof task==='function'&&!current.active,'invalid or concurrent monitor run');
  current={active:true,status:'MONITORING',samples:0,consecutiveCritical:0,consecutiveUnavailable:0,consecutiveThermal:0,consecutiveBattery:0,lastSample:null,stopReason:null};
  let done=false,timer=null;
  async function sample(){
   if(done||controller.signal.aborted)return;
   let resources,limits,energy=null,gpu=null;
   try{[resources,energy,gpu]=await Promise.all([observe(),observeEnergy?Promise.resolve().then(()=>observeEnergy()).catch(()=>null):Promise.resolve(null),observeGpu?Promise.resolve().then(()=>observeGpu()).catch(()=>null):Promise.resolve(null)]);limits=deriveHardwarePolicy(resources,policy);}catch{}
   if(done||controller.signal.aborted)return;
   current.samples++;
   if(!limits){
    current.consecutiveUnavailable++;current.consecutiveCritical=0;current.status='OBSERVATION_UNAVAILABLE';
    if(current.consecutiveUnavailable>=consecutiveSamples)current.stopReason='RESOURCE_OBSERVATION_LOST';
   }else{
    const critical=resources.availableBytes<limits.criticalAvailableBytes;
    current.lastSample={totalBytes:resources.totalBytes,availableBytes:resources.availableBytes,logicalCpuCount:resources.logicalCpuCount,criticalAvailableBytes:limits.criticalAvailableBytes,sampledAt:new Date().toISOString()};
    current.consecutiveUnavailable=0;current.consecutiveCritical=critical?current.consecutiveCritical+1:0;
    current.status=critical?'CRITICAL_MEMORY':'MONITORING';
    if(current.consecutiveCritical>=consecutiveSamples)current.stopReason='SUSTAINED_MEMORY_PRESSURE';
   }
   if(observeEnergy){
    const e=deriveEnergyPolicy(energy,limits?.maxTokens??768);
    current.energy=e;
    current.consecutiveThermal=e.telemetry.cpuTemperatureC!==null&&e.telemetry.cpuTemperatureC>=95?current.consecutiveThermal+1:0;
    current.consecutiveBattery=e.telemetry.batteryDischarging===true&&e.telemetry.batteryPercent!==null&&e.telemetry.batteryPercent<=5?current.consecutiveBattery+1:0;
    if(!current.stopReason&&current.consecutiveThermal>=consecutiveSamples)current.stopReason='SUSTAINED_THERMAL_PRESSURE';
    if(!current.stopReason&&current.consecutiveBattery>=consecutiveSamples)current.stopReason='SUSTAINED_LOW_BATTERY';
   }
   if(observeGpu)current.gpu=deriveGpuPolicy(gpu,limits?.maxTokens??768);
   if(current.stopReason){current.status='ABORT_REQUESTED';controller.abort();return;}
   timer=setTimeout(()=>{void sample();},intervalMs);timer.unref?.();
  }
  void sample();
  try{const result=await task(controller.signal);return {...result,resourceGuard:{...read(),active:false}};}
  finally{done=true;clearTimeout(timer);current.active=false;if(!current.stopReason)current.status='IDLE';}
 }
 return {run,read};
}
