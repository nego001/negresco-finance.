import {open,readFile,rename,unlink,lstat,mkdir,realpath} from 'node:fs/promises';
import {join,relative,isAbsolute,resolve} from 'node:path';
import {randomUUID,KeyObject} from 'node:crypto';
import {sealCognitiveGenesis,advanceCognitiveSnapshot,verifyCognitiveHistory,inspectCognitiveKeyRing,verifyRotatingCognitiveHistory,rotateCognitiveSnapshot,advanceRotatingCognitiveSnapshot} from './agent-cognitive-integrity-v1.mjs';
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
 const rotating=exact(config,['anchorDirectory','storeId','keyId','keyRing','initialize','rotate']);
 const single=exact(config,['anchorDirectory','storeId','keyId','key','initialize']);
 check(typeof directory==='string'&&directory.length>0&&(rotating||single)&&typeof config.anchorDirectory==='string'&&config.anchorDirectory.length>0&&id(config.storeId)&&id(config.keyId)&&typeof config.initialize==='boolean','invalid authenticated store configuration');
 const {storeId,keyId,initialize}=config;
 const entries=rotating?config.keyRing:null;
 if(rotating)check(typeof config.rotate==='boolean'&&!(initialize&&config.rotate)&&inspectCognitiveKeyRing(entries).activeKeyId===keyId,'invalid rotation policy');
 const key=rotating?entries.find(e=>e.keyId===keyId).key:config.key;
 check(key instanceof KeyObject&&key.type==='secret'&&key.symmetricKeySize===32,'invalid active key');
 const dataPath=resolve(directory),anchorPath=resolve(config.anchorDirectory);
 check(!nested(dataPath,anchorPath)&&!nested(anchorPath,dataPath),'separate anchor directory required');
 await mkdir(dataPath,{recursive:true,mode:0o700});await mkdir(anchorPath,{recursive:true,mode:0o700});
 const dir=await realpath(dataPath),trusted=await realpath(anchorPath);
 check(!nested(dir,trusted)&&!nested(trusted,dir),'separate real anchor directory required');
 const lease=await acquireCognitiveLease(trusted);
 try{
  const headPath=join(trusted,'head.json'),markerPath=join(dir,'authenticated.mode');
  const marker={schemaVersion:1,storeId,keyId};
  let head=null,last=null,loaded=false,history=[];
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
    check(!initialize&&exact(m,['schemaVersion','storeId','keyId'])&&m.schemaVersion===1&&m.storeId===storeId&&(rotating||m.keyId===keyId)&&head.storeId===storeId&&(rotating&&config.rotate||head.keyId===keyId)&&hex(head.tag),'authenticated store scope mismatch');
    history=[];let tag=head.tag;
    while(tag!==null){
     check(hex(tag)&&history.length<65,'invalid checkpoint chain');
     const e=await json(join(dir,'snapshot-'+tag+'.json'));
     check(e&&e.tag===tag,'authenticated snapshot missing or replaced');
     history.unshift(e);tag=e.previousTag;
    }
    check(history[0]?.keyId===m.keyId,'genesis key marker mismatch');
    const verified=rotating?verifyRotatingCognitiveHistory(history,entries,head,{allowRetiredHead:config.rotate}):verifyCognitiveHistory(history,key,head);last=history.at(-1);head=verified.anchor;
    return verified.payload;
   },
   async save(payload){
    check(loaded,'store not loaded');
    check(!rotating||!config.rotate,'rotation session cannot execute runtime');
    const n=last?(rotating?advanceRotatingCognitiveSnapshot(history,payload,entries,head):advanceCognitiveSnapshot(last,payload,key,head)):sealCognitiveGenesis(payload,storeId,keyId,key);
    // Write the mode marker before genesis. Incomplete initialization fails
    // closed. Snapshot first, then atomically replace the independently held head.
    if(!last){check(initialize&&!await exists(markerPath)&&!await exists(headPath),'genesis already exists');await atomic(dir,markerPath,marker);}
    const file=join(dir,'snapshot-'+n.anchor.tag+'.json');
    await atomic(dir,file,n.envelope);
    await atomic(trusted,headPath,n.anchor);
    last=n.envelope;head=n.anchor;history.push(n.envelope);
   },
   async rotate(){
    check(loaded&&last&&rotating&&config.rotate,'explicit rotation required');
    const n=rotateCognitiveSnapshot(history,entries,head);
    await atomic(dir,join(dir,'snapshot-'+n.anchor.tag+'.json'),n.envelope);
    await atomic(trusted,headPath,n.anchor);
    last=n.envelope;head=n.anchor;history.push(n.envelope);
    return {head:structuredClone(head),rotated:true,keyCustodyVerified:false,fixtureOnly:true};
   },
   get authenticated(){return last!==null;},
   get head(){return head?structuredClone(head):null;}
  };
  return await run(dir,storage);
 }finally{await releaseCognitiveLease(trusted,lease.lockId);}
}

export async function rotateAuthenticatedCognitiveStore(directory,config){
 return withAuthenticatedCheckpointStore(directory,config,async(dir,storage)=>{
  const lease=await acquireCognitiveLease(dir);
  try{await storage.read();return await storage.rotate();}
  finally{await releaseCognitiveLease(dir,lease.lockId);}
 });
}
