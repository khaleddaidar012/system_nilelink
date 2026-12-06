import {sha256} from '@noble/hashes/sha256'
import {driveGet,drivePost,DriveClientError} from './client'
export type UploadState='Pending'|'Hashing'|'Uploading'|'Paused'|'Reconnecting'|'Verifying'|'Scanning'|'Completed'|'Failed'|'Cancelled'
export type UploadJob={id:string;ownerId:string;name:string;bytes:number;sha256:string;parentId:string|null;lastModified:number;confirmedBytes:number;state:UploadState;error?:string;speed:number;needsFile?:boolean;targetId?:string}
const CHUNK=4*1024**2
async function database(){return new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open('nilelink-drive-uploads',1);req.onupgradeneeded=()=>req.result.createObjectStore('jobs',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function savedJobs(){const db=await database();try{return await new Promise<UploadJob[]>((resolve,reject)=>{const req=db.transaction('jobs').objectStore('jobs').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}finally{db.close()}}
async function persist(job:UploadJob){const db=await database();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('jobs','readwrite');tx.objectStore('jobs').put({...job});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})}finally{db.close()}}
async function removeSaved(id:string){const db=await database();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('jobs','readwrite');tx.objectStore('jobs').delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})}finally{db.close()}}
const hex=(value:Uint8Array)=>Array.from(value,n=>n.toString(16).padStart(2,'0')).join('')
export async function fileHash(file:File,signal:AbortSignal){const digest=sha256.create();for(let offset=0;offset<file.size;offset+=CHUNK){signal.throwIfAborted();digest.update(new Uint8Array(await file.slice(offset,offset+CHUNK).arrayBuffer()));await new Promise(resolve=>setTimeout(resolve,0))}return hex(digest.digest())}
const sleep=(ms:number,signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(signal.reason);return}const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);function abort(){clearTimeout(timer);reject(signal.reason)}signal.addEventListener('abort',abort,{once:true})})
export class UploadEngine {
 private jobs=new Map<string,UploadJob>();private files=new Map<string,File>();private active=new Map<string,AbortController>();private stopped=false;private slow=false
 private ownerId:string;private notify:(jobs:UploadJob[])=>void;private storageError:()=>void
 constructor(ownerId:string,notify:(jobs:UploadJob[])=>void,storageError:()=>void){this.ownerId=ownerId;this.notify=notify;this.storageError=storageError}
 async restore(){try{for(const job of await savedJobs()){if(job.ownerId!==this.ownerId)continue;if(['Completed','Cancelled'].includes(job.state)){void removeSaved(job.id).catch(()=>{});continue}this.jobs.set(job.id,{...job,speed:0,state:'Paused',needsFile:true})}this.publish()}catch{this.storageError()}}
 clearFinished(){for(const [id,job]of [...this.jobs.entries()]){if(['Completed','Cancelled','Failed'].includes(job.state)){this.jobs.delete(id);this.files.delete(id);void removeSaved(id).catch(()=>{})}}this.publish()}
 private publish(){this.notify([...this.jobs.values()].map(job=>({...job})))}
 private update(id:string,patch:Partial<UploadJob>){const job=this.jobs.get(id);if(!job)return;Object.assign(job,patch);this.publish();if(['Completed','Cancelled'].includes(job.state)){void removeSaved(id).catch(()=>{})}else{void persist(job).catch(this.storageError)}}
 enqueue(file:File,parentId:string|null,targetId?:string){if(!file.size)throw Error('EMPTY_FILE');const id=crypto.randomUUID();this.files.set(id,file);this.jobs.set(id,{id,ownerId:this.ownerId,name:file.name,bytes:file.size,sha256:'',parentId,lastModified:file.lastModified,confirmedBytes:0,state:'Pending',speed:0,targetId});this.update(id,{});this.pump();return id}
 pause(id:string){this.update(id,{state:'Paused',speed:0});this.active.get(id)?.abort()}
 resume(id:string){if(!this.files.has(id)){this.update(id,{needsFile:true,state:'Paused'});return}this.update(id,{state:'Pending',error:undefined});this.pump()}
 async attach(id:string,file:File){const job=this.jobs.get(id);if(!job||job.name!==file.name||job.bytes!==file.size)throw Error('FILE_IDENTITY_MISMATCH');const hash=await fileHash(file,new AbortController().signal);if(job.sha256&&job.sha256!==hash)throw Error('FILE_IDENTITY_MISMATCH');this.files.set(id,file);this.update(id,{sha256:hash,needsFile:false});this.resume(id)}
 async cancel(id:string){this.pause(id);const job=this.jobs.get(id);if(!job)return;try{await this.retry(id,new AbortController().signal,()=>drivePost('upload-cancel',{id}))}catch(error){if(!(error instanceof DriveClientError&&error.status===404)){this.update(id,{state:'Failed',error:error instanceof Error?error.message:'CANCEL_FAILED'});return}}this.update(id,{state:'Cancelled',needsFile:false,error:undefined});this.files.delete(id)}
 reconnect(){for(const job of this.jobs.values())if(job.state==='Reconnecting'&&this.files.has(job.id))this.update(job.id,{state:'Pending'});this.pump()}
 stop(){this.stopped=true;for(const [id,controller]of this.active){this.update(id,{state:'Paused',speed:0});controller.abort()}}
 private pump(){if(this.stopped)return;for(const job of this.jobs.values()){if(this.active.size>=(this.slow?1:2))break;if(job.state!=='Pending'||this.active.has(job.id)||!this.files.has(job.id))continue;const controller=new AbortController();this.active.set(job.id,controller);void this.run(job.id,controller.signal).finally(()=>{this.active.delete(job.id);this.pump()})}}
 private async run(id:string,signal:AbortSignal){
  const file=this.files.get(id)!,job=this.jobs.get(id)!
  try{
   if(!job.sha256){this.update(id,{state:'Hashing'});const hash=await fileHash(file,signal);this.update(id,{sha256:hash})}
   const created=await this.retry(id,signal,()=>drivePost('upload-create',{requestId:id,name:job.name,bytes:job.bytes,sha256:job.sha256,parentId:job.parentId,...(job.targetId?{targetId:job.targetId}:{})},signal))
   if(created.state==='quarantined')await this.retry(id,signal,()=>drivePost('upload-finalize',{id},signal))
   let chunkFailures=0,cachedStatus:any=null
   while(true){
    signal.throwIfAborted()
    const status=cachedStatus||await this.retry(id,signal,()=>driveGet('upload-status',{id},signal));cachedStatus=null
    this.update(id,{confirmedBytes:status.confirmedBytes})
    if(status.state==='ready'){this.update(id,{state:'Completed',confirmedBytes:job.bytes,speed:0,error:undefined});this.files.delete(id);window.dispatchEvent(new Event('nilelink-drive-changed'));return}
    if(status.error)throw Error(status.error)
    const chunkSize=status.chunkSize||CHUNK
    const confirmed=new Set<number>((status.parts||[]).map((p:{index:number})=>p.index)),count=Math.ceil(job.bytes/chunkSize)
    const index=Array.from({length:count},(_,i)=>i).find(i=>!confirmed.has(i))
    if(index===undefined){
     this.update(id,{state:status.state==='scanning'||status.state==='quarantined'?'Scanning':'Verifying',speed:0})
     if(status.state==='uploading')await this.retry(id,signal,()=>drivePost('upload-finalize',{id},signal))
     await sleep(2000,signal);continue
    }
    this.update(id,{state:'Uploading',error:undefined});const bytes=new Uint8Array(await file.slice(index*chunkSize,(index+1)*chunkSize).arrayBuffer()),digest=hex(sha256(bytes)),begin=performance.now()
    try{
     const res=await fetch('/api/admin/drive?'+new URLSearchParams({action:'upload-chunk',id,index:String(index)}),{method:'PUT',body:bytes,headers:{'x-drive-sha256':digest},signal})
     const data=await res.json();if(!res.ok)throw new DriveClientError(data.error||'UPLOAD_FAILED',res.status)
     if(data.index!==index||data.bytes!==bytes.length||data.sha256!==digest)throw new DriveClientError('CHECKSUM_MISMATCH',422)
     // A successful sealed-part receipt is authoritative. Avoid re-reading every
     // earlier disk receipt after every part; reconcile again after any loss.
     cachedStatus={...status,parts:[...(status.parts||[]),data],confirmedBytes:Math.min(job.bytes,status.confirmedBytes+data.bytes)}
     chunkFailures=0;const speed=bytes.length/Math.max(.001,(performance.now()-begin)/1000);this.slow=speed<80*1024;this.update(id,{speed,confirmedBytes:cachedStatus.confirmedBytes})
    }catch(error){if(signal.aborted)throw error;if(error instanceof DriveClientError&&error.status<500&&![408,409,429].includes(error.status)||chunkFailures>=7)throw error;this.update(id,{state:'Reconnecting',speed:0,error:error instanceof Error?error.message:'CONNECTION_INTERRUPTED'});await sleep(Math.min(15000,1000*2**chunkFailures++)+Math.random()*500,signal)}
    // Always query server-confirmed parts after a response loss before sending again.
   }
  }catch(error){if(!signal.aborted)this.update(id,{state:'Failed',speed:0,error:error instanceof Error?error.message:'UPLOAD_FAILED'})}
 }
 private async retry<T>(id:string,signal:AbortSignal,operation:()=>Promise<T>):Promise<T>{
  for(let attempt=0;;attempt++){
   signal.throwIfAborted()
   try{return await operation()}catch(error){if(signal.aborted)throw error;if(error instanceof DriveClientError&&error.status<500&&![408,409,429].includes(error.status)||attempt>=7)throw error;this.update(id,{state:'Reconnecting',speed:0,error:error instanceof Error?error.message:'CONNECTION_INTERRUPTED'});await sleep(Math.min(15000,1000*2**attempt)+Math.random()*500,signal)}
  }
 }
}
