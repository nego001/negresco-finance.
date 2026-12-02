import {platform} from 'node:os';
import {readFile,readdir,readlink} from 'node:fs/promises';
import {basename} from 'node:path';
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const number=(v,a,b)=>typeof v==='string'&&/^\d+$/.test(v.trim())&&int(Number(v.trim()),a,b)?Number(v.trim()):null;
const hex=v=>typeof v==='string'&&/^0x[0-9a-f]{4}$/i.test(v.trim())?v.trim().toLowerCase():null;
const drivers=['amdgpu','radeon','i915','xe','nouveau','nvidia','virtio_gpu','vmwgfx','panfrost','msm'];
const vendorNames={'0x1002':'AMD','0x8086':'INTEL','0x10de':'NVIDIA'};
export function normalizeGpuSample(card,raw){
 if(typeof card!=='string'||!/^card\d{1,4}$/.test(card)||!raw||typeof raw!=='object')throw new RangeError('invalid GPU sample');
 const vendorId=hex(raw.vendor),deviceId=hex(raw.device);
 const driver=drivers.includes(raw.driver)?raw.driver:null;
 const vramTotalBytes=number(raw.vramTotal,1,Number.MAX_SAFE_INTEGER);
 const vramUsedBytes=number(raw.vramUsed,0,vramTotalBytes??Number.MAX_SAFE_INTEGER);
 return {card,vendorId,deviceId,vendor:vendorNames[vendorId]??'UNKNOWN',driver,
  busyPercent:number(raw.busy,0,100),vramTotalBytes,vramUsedBytes,
  gttTotalBytes:number(raw.gttTotal,1,Number.MAX_SAFE_INTEGER),gttUsedBytes:number(raw.gttUsed,0,Number.MAX_SAFE_INTEGER),
  memoryTopology:'UNVERIFIED',accelerationSupported:null};
}
export async function observeHostGpu({os=platform(),list=readdir,read=readFile,link=readlink}={}){
 if(os!=='linux')return {status:'PLATFORM_UNSUPPORTED',devices:[]};
 let entries;try{entries=await list('/sys/class/drm');}catch{return {status:'GPU_INVENTORY_UNAVAILABLE',devices:[]};}
 const cards=entries.filter(n=>typeof n==='string'&&/^card\d{1,4}$/.test(n)).sort().slice(0,16);
 const devices=[];
 for(const card of cards){
  const root='/sys/class/drm/'+card+'/device';
  const safe=async file=>{try{return (await read(root+'/'+file,'utf8')).trim();}catch{return null;}};
  const driver=async()=>{try{return basename(await link(root+'/driver'));}catch{return null;}};
  const [vendor,device,drv,busy,vramTotal,vramUsed,gttTotal,gttUsed]=await Promise.all([safe('vendor'),safe('device'),driver(),safe('gpu_busy_percent'),safe('mem_info_vram_total'),safe('mem_info_vram_used'),safe('mem_info_gtt_total'),safe('mem_info_gtt_used')]);
  if(!vendor&&!device&&!drv&&busy===null&&vramTotal===null)continue;
  devices.push(normalizeGpuSample(card,{vendor,device,driver:drv,busy,vramTotal,vramUsed,gttTotal,gttUsed}));
 }
 return {status:devices.length?'GPU_INVENTORY_REPORTED':'NO_GPU_REPORTED',devices};
}
export function deriveGpuPolicy(observation,maxTokens){
 if(!int(maxTokens,16,1024))throw new RangeError('invalid GPU token limit');
 const devices=Array.isArray(observation?.devices)?observation.devices.slice(0,16):[];
 const readings=devices.map(d=>{
  const busyPercent=int(d?.busyPercent,0,100)?d.busyPercent:null;
  const total=int(d?.vramTotalBytes,1,Number.MAX_SAFE_INTEGER)?d.vramTotalBytes:null;
  const used=total!==null&&int(d?.vramUsedBytes,0,total)?d.vramUsedBytes:null;
  const memoryPercent=used!==null?100*used/total:null;
  return {card:typeof d?.card==='string'&&/^card\d{1,4}$/.test(d.card)?d.card:null,
   vendor:['AMD','INTEL','NVIDIA'].includes(d?.vendor)?d.vendor:'UNKNOWN',
   busyPercent,vramTotalBytes:total,vramUsedBytes:used,memoryPercent,memoryTopology:'UNVERIFIED'};
 });
 const pressure=readings.some(d=>d.busyPercent!==null&&d.busyPercent>=85||d.memoryPercent!==null&&d.memoryPercent>=90);
 const hasMetrics=readings.some(d=>d.busyPercent!==null||d.memoryPercent!==null);
 return {mode:pressure?'GPU_PRESSURE':hasMetrics?'GPU_OBSERVED':'GPU_METRICS_UNAVAILABLE',devices:readings,
  requestedBackend:pressure?'CPU_ONLY':'PROVIDER_AUTO',maxTokens:pressure?Math.min(maxTokens,256):maxTokens,
  preferSmallModel:pressure,keepAliveZero:pressure,additionalRamBytes:0,backendVerified:false,capacityGuaranteed:false};
}
