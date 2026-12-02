import {cpus,platform} from 'node:os';
import {readFile,readdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
const finite=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const unknown=()=>({cpuBusyPercent:null,cpuTemperatureC:null,batteryPercent:null,batteryDischarging:null});
function cpuSnapshot(){
 const rows=cpus();if(!rows.length)return null;
 let total=0,idle=0;
 for(const row of rows){for(const v of Object.values(row.times))total+=v;idle+=row.times.idle;}
 return {count:rows.length,total,idle};
}
export function calculateCpuBusy(before,after){
 if(!before||!after||before.count!==after.count)return null;
 const total=after.total-before.total,idle=after.idle-before.idle;
 return finite(total,1,Number.MAX_SAFE_INTEGER)&&finite(idle,0,total)?100*(total-idle)/total:null;
}
async function readText(path){try{return (await readFile(path,'utf8')).trim();}catch{return null;}}
async function entries(path,pattern){try{return (await readdir(path)).filter(n=>pattern.test(n)).slice(0,32);}catch{return [];}}
async function linuxSensors(){
 const out=unknown(),temps=[],batteries=[];
 for(const n of await entries('/sys/class/thermal',/^thermal_zone\d+$/)){
  const root='/sys/class/thermal/'+n,type=await readText(root+'/type');
  if(!type||!/(cpu|x86_pkg|coretemp|soc|package)/i.test(type))continue;
  const v=await readText(root+'/temp');
  if(v!==null&&/^-?\d+$/.test(v)&&finite(Number(v)/1000,-20,150))temps.push(Number(v)/1000);
 }
 if(temps.length)out.cpuTemperatureC=Math.max(...temps);
 for(const n of await entries('/sys/class/power_supply',/^[A-Za-z0-9_.-]{1,64}$/)){
  const root='/sys/class/power_supply/'+n;
  if(await readText(root+'/type')!=='Battery')continue;
  const [capacity,status]=await Promise.all([readText(root+'/capacity'),readText(root+'/status')]);
  if(capacity!==null&&/^\d+$/.test(capacity)&&finite(Number(capacity),0,100))batteries.push({capacity:Number(capacity),status});
 }
 const discharging=batteries.filter(b=>b.status==='Discharging');
 if(discharging.length){out.batteryDischarging=true;out.batteryPercent=Math.min(...discharging.map(b=>b.capacity));}
 else if(batteries.length){out.batteryPercent=Math.min(...batteries.map(b=>b.capacity));out.batteryDischarging=batteries.every(b=>['Charging','Full','Not charging'].includes(b.status))?false:null;}
 return out;
}
export async function observeHostEnergy(){
 const before=cpuSnapshot();
 const [,sensors]=await Promise.all([delay(200),platform()==='linux'?linuxSensors():Promise.resolve(unknown())]);
 return {...sensors,cpuBusyPercent:calculateCpuBusy(before,cpuSnapshot())};
}
export function deriveEnergyPolicy(observation,maxTokens){
 if(!Number.isSafeInteger(maxTokens)||maxTokens<16||maxTokens>1024)throw new RangeError('invalid energy token limit');
 const o=observation??unknown();
 const cpuBusyPercent=finite(o.cpuBusyPercent,0,100)?o.cpuBusyPercent:null;
 const cpuTemperatureC=finite(o.cpuTemperatureC,-20,150)?o.cpuTemperatureC:null;
 const batteryPercent=finite(o.batteryPercent,0,100)?o.batteryPercent:null;
 const batteryDischarging=typeof o.batteryDischarging==='boolean'?o.batteryDischarging:null;
 const telemetry={cpuBusyPercent,cpuTemperatureC,batteryPercent,batteryDischarging};
 const thermalCritical=cpuTemperatureC!==null&&cpuTemperatureC>=95;
 const batteryCritical=batteryDischarging===true&&batteryPercent!==null&&batteryPercent<=5;
 const economy=thermalCritical||batteryCritical||(cpuTemperatureC!==null&&cpuTemperatureC>=85)||(cpuBusyPercent!==null&&cpuBusyPercent>=85)||(batteryDischarging===true&&batteryPercent!==null&&batteryPercent<=20);
 return {telemetry,mode:thermalCritical||batteryCritical?'CRITICAL':economy?'ECONOMY':Object.values(telemetry).every(v=>v===null)?'UNAVAILABLE':'NORMAL',
 maxTokens:economy?Math.min(maxTokens,256):maxTokens,preferSmallModel:economy,keepAliveZero:economy,criticalReason:thermalCritical?'SUSTAINED_THERMAL_PRESSURE':batteryCritical?'SUSTAINED_LOW_BATTERY':null,heuristicOnly:true,hardwareProtectionGuaranteed:false};
}
