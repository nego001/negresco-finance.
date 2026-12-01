import {parentPort,workerData} from 'node:worker_threads';
import {performance} from 'node:perf_hooks';
// Fixed operations only; no arbitrary code, network, or filesystem interface.
const started=performance.now(),cpu=typeof process.threadCpuUsage==='function'?process.threadCpuUsage():null;
const heapBefore=process.memoryUsage().heapUsed;
let result;
if(workerData.operation==='COMPARE_CENTS'){
 const values=workerData.values;
 result={count:values.length,distinctCount:new Set(values).size,allEqual:values.every(v=>v===values[0])};
}else if(workerData.operation==='LIFECYCLE_PROBE'){
 await new Promise(resolve=>setTimeout(resolve,workerData.holdMs));
 result={probeCompleted:true};
}else throw new RangeError('unsupported worker operation');
const heapAfter=process.memoryUsage().heapUsed,delta=cpu?process.threadCpuUsage(cpu):null;
parentPort.postMessage({result,metrics:{workerWallMs:performance.now()-started,heapBeforeBytes:heapBefore,heapAfterBytes:heapAfter,threadCpuMicros:delta?delta.user+delta.system:null}});
