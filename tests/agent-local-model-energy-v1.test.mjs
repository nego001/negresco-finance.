import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateCpuBusy,deriveEnergyPolicy,observeHostEnergy} from '../packages/agent-core/src/local-model-energy-v1.mjs';
import {createResourcePressureMonitor} from '../packages/agent-core/src/local-model-pressure-v1.mjs';
import {createAutomaticModelSelector} from '../packages/agent-core/src/local-model-auto-runtime-v1.mjs';
const G=1073741824;
const res={totalBytes:16*G,availableBytes:10*G,logicalCpuCount:8,source:'HOST_OS',cgroupLimitKnown:false};
const reading=(x={})=>({cpuBusyPercent:20,cpuTemperatureC:60,batteryPercent:80,batteryDischarging:false,...x});
test('energy optimization measures CPU time deltas rather than CPU count',()=>{
 assert.equal(calculateCpuBusy({count:4,total:100,idle:50},{count:4,total:200,idle:75}),75);
 assert.equal(calculateCpuBusy({count:4,total:100,idle:50},{count:2,total:200,idle:75}),null);
});
test('energy optimization reduces workload under high CPU temperature or low unplugged battery',()=>{
 for(const x of [{cpuBusyPercent:90},{cpuTemperatureC:88},{batteryPercent:15,batteryDischarging:true}]){
 const p=deriveEnergyPolicy(reading(x),768);assert.equal(p.mode,'ECONOMY');assert.equal(p.maxTokens,256);assert.equal(p.keepAliveZero,true);}
 assert.equal(deriveEnergyPolicy(reading({batteryPercent:10}),768).mode,'NORMAL');
 assert.equal(deriveEnergyPolicy(null,768).mode,'UNAVAILABLE');
});
test('energy optimization distinguishes critical thresholds and unavailable values',()=>{
 assert.equal(deriveEnergyPolicy(reading({cpuTemperatureC:96}),768).criticalReason,'SUSTAINED_THERMAL_PRESSURE');
 assert.equal(deriveEnergyPolicy(reading({batteryPercent:4,batteryDischarging:true}),768).criticalReason,'SUSTAINED_LOW_BATTERY');
 assert.equal(deriveEnergyPolicy(reading({cpuTemperatureC:999}),768).telemetry.cpuTemperatureC,null);
});
test('energy optimization reads actual host CPU and optional sensors without fabricating values',async()=>{
 const r=await observeHostEnergy();for(const [k,min,max] of [['cpuBusyPercent',0,100],['cpuTemperatureC',-20,150],['batteryPercent',0,100]])assert.ok(r[k]===null||r[k]>=min&&r[k]<=max);
});
test('energy optimization automatically selects smaller model and blocks critical preflight',async()=>{
 let e=reading({cpuBusyPercent:95});
 const select=createAutomaticModelSelector({model:'qwen2.5:1.5b',port:11434,timeoutMs:2000,maxTokens:768},{adaptiveHardware:true,adaptiveEnergy:true},{observe:async()=>res,observeEnergy:async()=>e,inspect:async()=>({status:'INVENTORY_REPORTED',models:[{model:'qwen2.5:0.5b',sizeBytes:400000000,digest:'a'.repeat(64)},{model:'qwen2.5:3b',sizeBytes:2*G,digest:'b'.repeat(64)}]})});
 const a=await select('MULTI_AGENT_REVIEW','Teste');assert.equal(a.config.model,'qwen2.5:0.5b');assert.equal(a.config.maxTokens,256);assert.equal(a.config.keepAliveSeconds,0);
 e=reading({cpuTemperatureC:96});const b=await select('CONVERSATION','Teste');assert.equal(b.config,null);assert.equal(b.routing.status,'ENERGY_PREFLIGHT_BLOCKED');
});
test('energy optimization requests cancellation only for sustained thermal or battery pressure',async()=>{
 for(const [sample,reason] of [[reading({cpuTemperatureC:96}),'SUSTAINED_THERMAL_PRESSURE'],[reading({batteryPercent:4,batteryDischarging:true}),'SUSTAINED_LOW_BATTERY']]){
 const hold=setTimeout(()=>{},1000);
 try{const guard=createResourcePressureMonitor({observe:async()=>res,observeEnergy:async()=>sample,intervalMs:10}),c=new AbortController();
 const v=await guard.run(c,signal=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve({status:'CANCELLED'}),{once:true})));
 assert.equal(v.resourceGuard.stopReason,reason);assert.equal(v.resourceGuard.samples,2);}finally{clearTimeout(hold);}
 }
});
test('energy optimization does not abort just because CPU is busy or sensors are missing',async()=>{
 const guard=createResourcePressureMonitor({observe:async()=>res,observeEnergy:async()=>reading({cpuBusyPercent:100,cpuTemperatureC:null,batteryPercent:null,batteryDischarging:null}),intervalMs:10}),c=new AbortController();
 const v=await guard.run(c,async()=>{await new Promise(r=>setTimeout(r,50));return {status:'OK'};});
 assert.equal(c.signal.aborted,false);assert.equal(v.resourceGuard.stopReason,null);assert.equal(v.resourceGuard.energy.mode,'ECONOMY');
});
