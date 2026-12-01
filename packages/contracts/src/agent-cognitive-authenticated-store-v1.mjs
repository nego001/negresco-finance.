import {open,readFile,rename,unlink,lstat,mkdir,realpath} from 'node:fs/promises';
import {join,relative,isAbsolute,resolve} from 'node:path';
import {randomUUID,KeyObject} from 'node:crypto';
import {sealCognitiveGenesis,advanceCognitiveSnapshot,verifyCognitiveHistory} from './agent-cognitive-integrity-v1.mjs';
import {acquireCognitiveLease,releaseCognitiveLease} from './agent-cognitive-lease-v1.mjs';
// The caller must supply a private trusted anchor directory and protected key.
// Different directories are not a security boundary by themselves.
const check=(ok,msg)=>{if(!ok)throw new RangeError(msg)};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const exact=(o,ks)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable&&Object.hasOwn(d,'value')});
async function json(path){
 try{const st=await lstat(path);check(st.isFile()&&st.size<=131072,'invalid store file');return JSON.parse(await readFile(path,'utf8'));}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function exists(path){try{await lstat(path);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function atomic(dir,path,value){
 const temp=join(dir,'auth-'+randomUUID()+'.tmp');let f;
 try{
  f=await open(temp,'wx',0o600);await f.writeFile(JSON.stringify(value));await f.sync();await f.close();f=null;
  await rename(temp,path);
  if(process.platform!=='win32'){const d=await open(dir,'r');try{await d.sync();}finally{await d.close();}}
 }finally{if(f)await f.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
const nested=(a,b)=>{const r=relative(a,b);return r===''||(!r.startsWith('..')&&!isAbsolute(r));};
export async function withAuthenticatedCheckpointStore(directory,config,run){
 check(typeof directory==='string'&&directory.length>0&&exact(config,['anchorDirectory','storeId','keyId','key','initialize'])&&typeof config.anchorDirectory==='string'&&config.anchorDirectory.length>0&&id(config.storeId)&&id(config.keyId)&&config.key instanceof KeyObject&&config.key.type==='secret'&&config.key.symmetricKeySize===32&&typeof config.initialize==='boolean','invalid authenticated store configuration');
 const {storeId,keyId,key,initialize}=config;
 const dataPath=resolve(directory),anchorPath=resolve(config.anchorDirectory);
 check(!nested(dataPath,anchorPath)&&!nested(anchorPath,dataPath),'separate anchor directory required');
 await mkdir(dataPath,{recursive:true,mode:0o700});await mkdir(anchorPath,{recursive:true,mode:0o700});
 const dir=await realpath(dataPath),trusted=await realpath(anchorPath);
 check(!nested(dir,trusted)&&!nested(trusted,dir),'separate real anchor directory required');
 const lease=await acquireCognitiveLease(trusted);
 try{
  const headPath=join(trusted,'head.json'),markerPath=join(dir,'authenticated.mode');
  const marker={schemaVersion:1,storeId,keyId};
  let head=null,last=null,loaded=false;
  const storage={
   async read(){
    check(!loaded,'store already loaded');loaded=true;
    check(!await exists(join(dir,'checkpoint.json')),'legacy checkpoint requires explicit migration');
    head=await json(headPath);
    const markerPresent=await exists(markerPath),m=await json(markerPath);
    if(!head){
     check(initialize&&!markerPresent&&!await exists(headPath),'trusted head missing or incomplete initialization');
     return null;
    }
    check(!initialize&&exact(m,['schemaVersion','storeId','keyId'])&&m.schemaVersion===1&&m.storeId===storeId&&m.keyId===keyId&&head.storeId===storeId&&head.keyId===keyId&&hex(head.tag),'authenticated store scope mismatch');
    const history=[];let tag=head.tag;
    while(tag!==null){
     check(hex(tag)&&history.length<65,'invalid checkpoint chain');
     const e=await json(join(dir,'snapshot-'+tag+'.json'));
     check(e&&e.tag===tag,'authenticated snapshot missing or replaced');
     history.unshift(e);tag=e.previousTag;
    }
    const verified=verifyCognitiveHistory(history,key,head);last=history.at(-1);head=verified.anchor;
    return verified.payload;
   },
   async save(payload){
    check(loaded,'store not loaded');
    const n=last?advanceCognitiveSnapshot(last,payload,key,head):sealCognitiveGenesis(payload,storeId,keyId,key);
    // Write the mode marker before genesis. Incomplete initialization fails
    // closed. Snapshot first, then atomically replace the independently held head.
    if(!last){check(initialize&&!await exists(markerPath)&&!await exists(headPath),'genesis already exists');await atomic(dir,markerPath,marker);}
    const file=join(dir,'snapshot-'+n.anchor.tag+'.json');
    await atomic(dir,file,n.envelope);
    await atomic(trusted,headPath,n.anchor);
    last=n.envelope;head=n.anchor;
   },
   get authenticated(){return last!==null;},
   get head(){return head?structuredClone(head):null;}
  };
  return await run(dir,storage);
 }finally{await releaseCognitiveLease(trusted,lease.lockId);}
}
