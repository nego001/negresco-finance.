import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {normalizeGpuSample,observeHostGpu,deriveGpuPolicy} from '../packages/agent-core/src/local-model-gpu-v1.mjs';
import {createAutomaticModelSelector} from '../packages/agent-core/src/local-model-auto-runtime-v1.mjs';
import {createResourcePressureMonitor} from '../packages/agent-core/src/local-model-pressure-v1.mjs';
import {runLocalSpecialistFixture} from '../packages/agent-core/src/local-model-v1.mjs';
const G=1073741824;
const gpu=(busy='20',used='100')=>normalizeGpuSample('card0',{vendor:'0x1002',device:'0x1638',driver:'amdgpu',busy,vramTotal:'1000',vramUsed:used,gttTotal:'4000',gttUsed:'1000'});
test('GPU optimization normalizes sysfs counters without guessing integrated or dedicated topology',()=>{
 const r=gpu();assert.equal(r.vendor,'AMD');assert.equal(r.busyPercent,20);assert.equal(r.vramTotalBytes,1000);assert.equal(r.gttTotalBytes,4000);assert.equal(r.memoryTopology,'UNVERIFIED');assert.equal(r.accelerationSupported,null);
 assert.equal(gpu('101','1001').busyPercent,null);assert.equal(gpu('101','1001').vramUsedBytes,null);
});
test('GPU optimization uses restricted DRM paths and treats missing metrics as unavailable',async()=>{
 const calls=[],files={vendor:'0x1002',device:'0x1638',gpu_busy_percent:'90',mem_info_vram_total:'1000',mem_info_vram_used:'100'};
 const r=await observeHostGpu({os:'linux',list:async()=>['card0','card0-HDMI-A-1','renderD128','../evil'],read:async p=>{calls.push(p);const k=p.split('/').at(-1);if(!Object.hasOwn(files,k))throw Error('missing');return files[k];},link:async()=>'/sys/bus/pci/drivers/amdgpu'});
 assert.equal(r.devices.length,1);assert.equal(r.devices[0].busyPercent,90);assert.ok(calls.every(p=>p.startsWith('/sys/class/drm/card0/device/')));
 assert.equal((await observeHostGpu({os:'win32'})).status,'PLATFORM_UNSUPPORTED');
 assert.equal((await observeHostGpu({os:'linux',list:async()=>{throw Error('missing');}})).status,'GPU_INVENTORY_UNAVAILABLE');
});
test('GPU optimization never adds graphics memory to host RAM and requests CPU fallback only under observed pressure',()=>{
 for(const x of [gpu('85'),gpu('20','900')]){const r=deriveGpuPolicy({devices:[x]},768);assert.equal(r.requestedBackend,'CPU_ONLY');assert.equal(r.maxTokens,256);assert.equal(r.additionalRamBytes,0);assert.equal(r.backendVerified,false);}
 assert.equal(deriveGpuPolicy({devices:[gpu()]},768).requestedBackend,'PROVIDER_AUTO');
 assert.equal(deriveGpuPolicy(null,768).mode,'GPU_METRICS_UNAVAILABLE');
});
test('GPU optimization samples actual host without inventing hardware support',async()=>{
 const r=await observeHostGpu();assert.ok(Array.isArray(r.devices));assert.ok(r.devices.every(d=>d.accelerationSupported===null&&d.memoryTopology==='UNVERIFIED'));
});
test('GPU optimization automatically changes model and backend request for next inference',async()=>{
 let busy='95';const res={totalBytes:16*G,availableBytes:10*G,logicalCpuCount:8,source:'HOST_OS',cgroupLimitKnown:false};
 const select=createAutomaticModelSelector({model:'qwen2.5:1.5b',port:11434,timeoutMs:2000,maxTokens:768},{adaptiveGpu:true},{observe:async()=>res,observeGpu:async()=>({devices:[gpu(busy)]}),inspect:async()=>({status:'INVENTORY_REPORTED',models:[{model:'qwen2.5:0.5b',sizeBytes:400000000,digest:'a'.repeat(64)},{model:'qwen2.5:3b',sizeBytes:2*G,digest:'b'.repeat(64)}]})});
 const a=await select('MULTI_AGENT_REVIEW','Teste');assert.equal(a.config.model,'qwen2.5:0.5b');assert.equal(a.config.gpuMode,'CPU_ONLY');assert.equal(a.config.keepAliveSeconds,0);
 busy='10';const b=await select('MULTI_AGENT_REVIEW','Teste');assert.equal(b.config.model,'qwen2.5:3b');assert.equal(Object.hasOwn(b.config,'gpuMode'),false);
});
test('GPU optimization forwards CPU-only option to the loopback adapter and preserves defaults',async t=>{
 const calls=[],model='qwen2.5:0.5b',s=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);calls.push(JSON.parse(Buffer.concat(chunks).toString()));
  res.end(JSON.stringify({model,done:true,done_reason:'stop',message:{role:'assistant',content:'Resposta fictícia'}}));
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const cfg={model,port:s.address().port,timeoutMs:2000,maxTokens:256,keepAliveSeconds:0},req={agentId:'finance',question:'Teste',facts:[],fixtureOnly:true,allowLocalInference:true};
 const a=await runLocalSpecialistFixture(req,{...cfg,gpuMode:'CPU_ONLY'});assert.equal(a.status,'UNVERIFIED_MODEL_REPLY');assert.equal(calls[0].options.num_gpu,0);
 await runLocalSpecialistFixture(req,cfg);assert.equal(Object.hasOwn(calls[1].options,'num_gpu'),false);
 await assert.rejects(runLocalSpecialistFixture(req,{...cfg,gpuMode:'FORCE_GPU'}),RangeError);
});
test('GPU optimization observes graphics pressure during inference without aborting for GPU use alone',async()=>{
 const res={totalBytes:8*G,availableBytes:6*G,logicalCpuCount:4,source:'HOST_OS',cgroupLimitKnown:false};
 const guard=createResourcePressureMonitor({observe:async()=>res,observeGpu:async()=>({devices:[gpu('100')]}),intervalMs:10}),c=new AbortController();
 const r=await guard.run(c,async()=>{await new Promise(r=>setTimeout(r,50));return {status:'OK'};});
 assert.equal(c.signal.aborted,false);assert.equal(r.resourceGuard.gpu.mode,'GPU_PRESSURE');assert.equal(r.resourceGuard.gpu.backendVerified,false);
});
