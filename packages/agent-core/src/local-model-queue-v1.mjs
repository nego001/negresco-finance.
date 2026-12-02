import {performance} from 'node:perf_hooks';
const check=(ok,m)=>{if(!ok)throw new RangeError(m)};
const kinds=['INTERACTIVE','COLLECTIVE'];
export function createLocalInferenceQueue({maxPending=8,maxWaitMs=120000,interactiveBurst=2}={}){
 check(Number.isSafeInteger(maxPending)&&maxPending>=1&&maxPending<=32&&Number.isSafeInteger(maxWaitMs)&&maxWaitMs>=10&&maxWaitMs<=600000&&Number.isSafeInteger(interactiveBurst)&&interactiveBurst>=1&&interactiveBurst<=8,'invalid queue limits');
 const pending=[];let running=null,burst=0,completed=0,expired=0,cancelled=0,rejected=0;
 const read=()=>({running:running?running.kind:null,pendingCount:pending.length,interactivePending:pending.filter(j=>j.kind==='INTERACTIVE').length,collectivePending:pending.filter(j=>j.kind==='COLLECTIVE').length,maxPending,maxWaitMs,maxConcurrent:1,completed,expired,cancelled,rejected,persisted:false,fixtureOnly:true});
 function remove(j){const i=pending.indexOf(j);if(i<0)return false;pending.splice(i,1);clearTimeout(j.timer);j.signal?.removeEventListener('abort',j.abort);return true;}
 function rejectPending(j,status){if(!remove(j))return;if(status==='QUEUE_EXPIRED')expired++;else cancelled++;j.resolve({status});}
 function drain(){
  if(running)return;
  while(pending.length){
   const collective=pending.findIndex(j=>j.kind==='COLLECTIVE'),interactive=pending.findIndex(j=>j.kind==='INTERACTIVE');
   const i=collective>=0&&(interactive<0||burst>=interactiveBurst)?collective:interactive>=0?interactive:0;
   const j=pending[i];
   if(j.signal?.aborted){rejectPending(j,'QUEUE_CANCELLED');continue;}
   if(performance.now()-j.queuedAt>=maxWaitMs){rejectPending(j,'QUEUE_EXPIRED');continue;}
   remove(j);running=j;
   burst=j.kind==='INTERACTIVE'?Math.min(interactiveBurst,burst+1):0;
   const queueWaitMs=performance.now()-j.queuedAt;
   // Keep the running slot occupied until the underlying task settles,
   // even when cancellation has been requested.
   Promise.resolve().then(()=>j.signal?.aborted?{status:'QUEUE_CANCELLED'}:j.run(j.signal)).then(value=>{
    completed++;j.resolve({status:'EXECUTED',value,queueWaitMs});
   },error=>j.reject(error)).finally(()=>{running=null;drain();});
   return;
  }
  burst=0;
 }
 function submit(kind,run,signal){
  check(kinds.includes(kind)&&typeof run==='function'&&(signal===undefined||signal instanceof AbortSignal),'invalid queue job');
  if(signal?.aborted){cancelled++;return Promise.resolve({status:'QUEUE_CANCELLED'});}
  if(running&&pending.length>=maxPending){rejected++;return Promise.resolve({status:'QUEUE_FULL'});}
  return new Promise((resolve,reject)=>{
   const j={kind,run,signal,resolve,reject,queuedAt:performance.now()};
   j.abort=()=>rejectPending(j,'QUEUE_CANCELLED');
   j.timer=setTimeout(()=>rejectPending(j,'QUEUE_EXPIRED'),maxWaitMs);
   j.timer.unref?.();pending.push(j);signal?.addEventListener('abort',j.abort,{once:true});drain();
  });
 }
 return {read,submit};
}
