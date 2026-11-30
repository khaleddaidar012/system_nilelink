import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {mkdir,open,rename,lstat,readdir,readFile,unlink,rmdir} from 'node:fs/promises'
import type {Config} from './config.js'
import {AgentError,objectId,plainDirectory,shard} from './paths.js'
import {ObjectStore,type Receipt} from './store.js'
import {defenderScan,type Scanner,type ScanResult} from './scan.js'
import {contentType} from './file-type.js'

export type UploadSession={id:string;fileId:string;bytes:number;sha256:string;chunkSize:number;createdAt:string;expiresAt:string;
  state:'uploading'|'verifying'|'quarantined'|'scanning'|'ready'|'failed'|'cancelled';scan?:ScanResult;error?:string;mime?:string}
type Chunk={index:number;bytes:number;sha256:string}
const CHUNK=4*1024**2, MAX_FILE=10*1024**3, MAX_SESSIONS=100
const hashPattern=/^[a-f0-9]{64}$/
export class SessionStore {
  readonly root:string
  private locks=new Set<string>()
  private jobs=new Map<string,Promise<void>>()
  private accepting=true
  private stopped=false
  private scanAbort=new AbortController()
  private creating=false
  private largeStore:ObjectStore
  private readyStore:ObjectStore
  get activeUploads(){return this.locks.size}
  get activeFinalizations(){return this.jobs.size}
  async metrics() {
    let visited=0
    const walk=async(directory:string):Promise<number>=>{
      await plainDirectory(directory);let bytes=0
      for(const entry of await readdir(directory,{withFileTypes:true})){
        if(++visited>50000)throw new AgentError('metrics_limit',503)
        const file=path.join(directory,entry.name),st=await lstat(file)
        if(st.isSymbolicLink())throw new AgentError('unsafe_directory',503)
        if(st.isDirectory())bytes+=await walk(file)
        else if(st.isFile()&&entry.name==='content.blob'){if(st.nlink!==1)throw new AgentError('unsafe_object',503);bytes+=st.size}
      }
      return bytes
    }
    const [readyBytes,quarantineAndChunkBytes]=await Promise.all([walk(this.config.storageRoot),walk(this.config.quarantineRoot)])
    return {checkedAt:new Date().toISOString(),readyBytes,quarantineAndChunkBytes,managedBytes:readyBytes+quarantineAndChunkBytes,activeUploads:this.activeUploads,activeFinalizations:this.activeFinalizations}
  }
  private async deleteKnown(directory:string,names:Set<string>) {
    await plainDirectory(directory)
    const entries=await readdir(directory,{withFileTypes:true})
    for(const entry of entries){
      if(!names.has(entry.name))throw new AgentError('unexpected_storage_entry',409)
      const file=path.join(directory,entry.name),st=await lstat(file)
      if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1)throw new AgentError('unsafe_object',503)
    }
    for(const entry of entries)await unlink(path.join(directory,entry.name))
    await rmdir(directory)
  }
  async remove(id:string) {
    objectId(id)
    for(const entry of await readdir(this.root,{withFileTypes:true}))if(entry.isDirectory()&&/^[a-f0-9-]{36}$/.test(entry.name)){
      const session=await this.load(entry.name)
      if(session.fileId===id&&(this.jobs.has(session.id)||this.locks.has(session.id)||!['ready','cancelled','failed'].includes(session.state)&&Date.parse(session.expiresAt)>Date.now()))throw new AgentError('file_busy',409)
    }
    for(const root of [this.config.storageRoot,this.config.quarantineRoot]){
      let directory:string
      try{directory=path.join(await shard(root,id),id);await lstat(directory)}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')continue;throw error}
      await this.deleteKnown(directory,new Set(['content.blob','receipt.json','ready.json']))
    }
    return {deleted:true,id}
  }
  async cleanup(dryRun=true,limit=20,ids?:string[]) {
    if(!Number.isSafeInteger(limit)||limit<1||limit>20)throw new AgentError('invalid_limit')
    if(!dryRun&&(!Array.isArray(ids)||ids.length>20||ids.length<1))throw new AgentError('explicit_session_ids_required')
    if(ids)for(const id of ids)objectId(id)
    const results:{id:string;state:'eligible'|'removed'}[]=[]
    for(const entry of await readdir(this.root,{withFileTypes:true})){
      if(results.length>=limit)break
      if(!entry.isDirectory()||!/^[a-f0-9-]{36}$/.test(entry.name))continue
      if(ids&&!ids.includes(entry.name))continue
      const session=await this.load(entry.name)
      if(this.jobs.has(session.id)||this.locks.has(session.id)||session.state!=='cancelled'&&Date.parse(session.expiresAt)>Date.now())continue
      if(dryRun){results.push({id:session.id,state:'eligible'});continue}
      if(session.state!=='ready')await this.remove(session.fileId)
      this.locks.add(session.id)
      try{
        const directory=await this.directory(session.id),entries=await readdir(directory,{withFileTypes:true})
        for(const child of entries){
          if(child.name==='session.json')continue
          if(!child.isDirectory()||!/^\d{6}$|^\.part-[a-f0-9-]{36}$/.test(child.name))throw new AgentError('unexpected_storage_entry',409)
          await this.deleteKnown(path.join(directory,child.name),new Set(['content.blob','receipt.json']))
        }
        await this.deleteKnown(directory,new Set(['session.json']));results.push({id:session.id,state:'removed'})
      }finally{this.locks.delete(session.id)}
    }
    return {dryRun,results}
  }
  constructor(readonly config:Config,private scanner:Scanner=defenderScan) {
    this.root=path.join(config.quarantineRoot,'sessions-v2')
    this.largeStore=new ObjectStore({...config,maxUploadBytes:MAX_FILE})
    this.readyStore=new ObjectStore({...config,quarantineRoot:config.storageRoot,maxUploadBytes:MAX_FILE})
  }
  async initialize() {
    await plainDirectory(this.config.quarantineRoot)
    await mkdir(this.root).catch(e=>{if(e.code!=='EEXIST')throw e});await plainDirectory(this.root)
  }
  private async directory(id:string) {
    objectId(id);await plainDirectory(this.root)
    const value=path.join(this.root,id);await plainDirectory(value);return value
  }
  private async safeJSON<T>(file:string):Promise<T> {
    const st=await lstat(file)
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>8192)throw new AgentError('unsafe_metadata',503)
    return JSON.parse(await readFile(file,'utf8'))
  }
  private async atomicJSON(directory:string,name:string,value:unknown) {
    await plainDirectory(directory)
    const temp=path.join(directory,`.metadata-${randomUUID()}`),handle=await open(temp,'wx',0o600)
    try { await handle.writeFile(JSON.stringify(value));await handle.sync() } finally { await handle.close() }
    try {
      const target=path.join(directory,name)
      try { const st=await lstat(target);if(st.isSymbolicLink()||!st.isFile()||st.nlink!==1)throw new AgentError('unsafe_metadata',503) } catch(e) {if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
      await rename(temp,target)
    } finally {await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}
  }
  async load(id:string):Promise<UploadSession> {
    try {
      const session=await this.safeJSON<UploadSession>(path.join(await this.directory(id),'session.json'))
      if(session.id!==id||!Number.isSafeInteger(session.bytes)||session.bytes<1||session.bytes>MAX_FILE||![1024**2,2*1024**2,CHUNK].includes(session.chunkSize)||!hashPattern.test(session.sha256)||!Number.isFinite(Date.parse(session.expiresAt)))throw new AgentError('invalid_session',503)
      objectId(session.fileId);return session
    } catch(e) {if((e as NodeJS.ErrnoException).code==='ENOENT')throw new AgentError('session_not_found',404);throw e}
  }
  private async save(session:UploadSession) {await this.atomicJSON(await this.directory(session.id),'session.json',session)}
  async create(id:string,input:Record<string,unknown>) {
    objectId(id);const fileId=objectId(String(input.fileId||'')),bytes=Number(input.bytes),sha256=String(input.sha256||''),chunkSize=Number(input.chunkSize||CHUNK)
    if(!this.accepting)throw new AgentError('stopping',503)
    if(!Number.isSafeInteger(bytes)||bytes<1||bytes>MAX_FILE||!hashPattern.test(sha256)||![1024**2,2*1024**2,CHUNK].includes(chunkSize))throw new AgentError('invalid_session')
    try {
      const existing=await this.load(id)
      if(existing.fileId!==fileId||existing.bytes!==bytes||existing.sha256!==sha256||existing.chunkSize!==chunkSize)throw new AgentError('session_conflict',409)
      return this.status(id)
    }catch(e){if(!(e instanceof AgentError)||e.status!==404)throw e}
    if(this.creating)throw new AgentError('session_capacity',503)
    this.creating=true
    try {
      let count=0,reserved=bytes
      for(const entry of (await readdir(this.root,{withFileTypes:true}))) {
        if(!entry.isDirectory()||!/^[a-f0-9-]{36}$/.test(entry.name))continue
        const previous=await this.load(entry.name)
        if(!['ready','cancelled'].includes(previous.state)&&Date.parse(previous.expiresAt)>Date.now()){count++;reserved+=previous.bytes}
      }
      if(count>=MAX_SESSIONS)throw new AgentError('session_capacity',503)
      const disk=await this.largeStore.disk(this.config.quarantineRoot)
      if(BigInt(disk.freeBytes)<BigInt(reserved*2)+BigInt(this.config.minFreeBytes))throw new AgentError('insufficient_storage',507)
      const session:UploadSession={id,fileId,bytes,sha256,chunkSize,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+7*86400000).toISOString(),state:'uploading'}
      const directory=path.join(this.root,id);await mkdir(directory,{mode:0o700});await this.save(session)
      return this.status(id)
    }finally{this.creating=false}
  }
  private async chunks(session:UploadSession):Promise<Chunk[]> {
    const directory=await this.directory(session.id),parts:Chunk[]=[]
    for(const entry of await readdir(directory,{withFileTypes:true})) {
      if(!/^\d{6}$/.test(entry.name))continue
      const index=Number(entry.name)
      if(index>=Math.ceil(session.bytes/session.chunkSize))throw new AgentError('invalid_chunk',503)
      const partDir=path.join(directory,entry.name);await plainDirectory(partDir)
      const receipt=await this.safeJSON<Chunk>(path.join(partDir,'receipt.json')),st=await lstat(path.join(partDir,'content.blob'))
      const expected=Math.min(session.chunkSize,session.bytes-index*session.chunkSize)
      if(receipt.index!==index||receipt.bytes!==expected||!hashPattern.test(receipt.sha256)||!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size!==expected)throw new AgentError('invalid_chunk',503)
      parts.push(receipt)
    }
    return parts.sort((a,b)=>a.index-b.index)
  }
  async status(id:string) {
    const session=await this.load(id),parts=await this.chunks(session)
    if((['verifying','scanning'].includes(session.state)||session.state==='quarantined'&&!session.scan)&&!this.jobs.has(id)&&this.accepting)this.startJob(id)
    return {...session,parts,confirmedBytes:parts.reduce((sum,p)=>sum+p.bytes,0)}
  }
  async chunk(id:string,index:number,body:AsyncIterable<Uint8Array>,digest:string,bytes:number) {
    if(!this.accepting)throw new AgentError('stopping',503)
    if(this.locks.has(id))throw new AgentError('session_busy',409)
    if(this.locks.size>=this.config.maxActiveUploads)throw new AgentError('upload_capacity',503)
    this.locks.add(id);let temporary:string|undefined
    try {
      const session=await this.load(id)
      if(session.state!=='uploading'||Date.parse(session.expiresAt)<=Date.now())throw new AgentError('session_expired_or_closed',409)
      const expected=Math.min(session.chunkSize,session.bytes-index*session.chunkSize)
      if(!Number.isSafeInteger(index)||index<0||index>=Math.ceil(session.bytes/session.chunkSize)||bytes!==expected||!hashPattern.test(digest))throw new AgentError('invalid_chunk')
      const directory=await this.directory(id),partName=String(index).padStart(6,'0'),target=path.join(directory,partName)
      const prior=(await this.chunks(session)).find(p=>p.index===index)
      if(prior) {
        // Read and verify a retry before acknowledging it; never append twice.
        let length=0;const hash=createHash('sha256')
        for await(const data of body){length+=data.byteLength;if(length>bytes)throw new AgentError('invalid_chunk',422);hash.update(data)}
        if(prior.sha256!==digest||hash.digest('hex')!==digest||length!==bytes)throw new AgentError('chunk_conflict',409)
        return {index,bytes,sha256:digest,replayed:true}
      }
      const candidate=path.join(directory,`.part-${randomUUID()}`);await mkdir(candidate);temporary=candidate
      const handle=await open(path.join(candidate,'content.blob'),'wx',0o600);let length=0;const hash=createHash('sha256')
      try {
        for await(const data of body) {
          if(this.stopped)throw new AgentError('stopping',503)
          length+=data.byteLength;if(length>bytes)throw new AgentError('invalid_chunk',422);hash.update(data)
          let offset=0;while(offset<data.byteLength){const written=await handle.write(data,offset);if(!written.bytesWritten)throw new AgentError('write_failed',503);offset+=written.bytesWritten}
        }
        if(length!==bytes||hash.digest('hex')!==digest)throw new AgentError('integrity_mismatch',422)
        await handle.sync()
      }finally{await handle.close()}
      await this.atomicJSON(candidate,'receipt.json',{index,bytes,sha256:digest});await plainDirectory(directory)
      await rename(candidate,target);temporary=undefined
      return {index,bytes,sha256:digest,replayed:false}
    }finally {
      try {if(temporary){await plainDirectory(temporary);for(const f of ['content.blob','receipt.json'])await unlink(path.join(temporary,f)).catch(e=>{if(e.code!=='ENOENT')throw e});await rmdir(temporary)}}
      finally{this.locks.delete(id)}
    }
  }
  async finalize(id:string) {
    if(!this.accepting)throw new AgentError('stopping',503)
    if(this.jobs.has(id))return this.status(id)
    if(this.locks.has(id))throw new AgentError('session_busy',409)
    this.locks.add(id)
    try {
    const session=await this.load(id)
    if(session.state==='cancelled'||Date.parse(session.expiresAt)<=Date.now())throw new AgentError('session_expired_or_closed',409)
    if(session.state==='ready')return this.status(id)
    const chunks=await this.chunks(session)
    if(chunks.length!==Math.ceil(session.bytes/session.chunkSize))throw new AgentError('missing_chunks',409)
    if(session.state==='failed')throw new AgentError('session_failed',409)
    session.state='verifying';await this.save(session);this.startJob(id)
    return {...session,parts:chunks}
    }finally{this.locks.delete(id)}
  }
  private startJob(id:string) {
    if(this.jobs.has(id)||this.jobs.size>=1)return
    const job=this.finish(id).catch(async(error:unknown)=>{
      const code=error instanceof AgentError?error.code:((error as NodeJS.ErrnoException)?.code||'verification_or_storage_failed')
      try{const s=await this.load(id);if(!this.stopped){s.state='failed';s.error=/^[a-zA-Z0-9_]{1,64}$/.test(code)?code:'verification_or_storage_failed';await this.save(s)}}catch{}
    }).finally(()=>this.jobs.delete(id))
    this.jobs.set(id,job)
  }
  private async *streamChunks(session:UploadSession) {
    const directory=await this.directory(session.id)
    for(const chunk of await this.chunks(session)) {
      if(this.stopped)throw new AgentError('stopping',503)
      const hash=createHash('sha256');let bytes=0
      for await(const data of createReadStream(path.join(directory,String(chunk.index).padStart(6,'0'),'content.blob'))) {
        if(this.stopped)throw new AgentError('stopping',503)
        hash.update(data);bytes+=(data as Buffer).length;yield data as Buffer
      }
      if(bytes!==chunk.bytes||hash.digest('hex')!==chunk.sha256)throw new AgentError('chunk_corrupt',422)
    }
  }
  private async finish(id:string) {
    const session=await this.load(id)
    // A concurrent status reader can have observed scanning just before publication.
    // Never let that stale observation restart an already completed job.
    if(session.state==='ready'||session.state==='cancelled'||session.state==='failed')return
    let receipt:Receipt
    try{receipt=await this.largeStore.inspect(session.fileId)}catch(e){if(!(e instanceof AgentError)||e.status!==404)throw e;receipt=await this.largeStore.receive(session.fileId,this.streamChunks(session),session.sha256,session.bytes)}
    if(receipt.bytes!==session.bytes||receipt.sha256!==session.sha256)throw new AgentError('integrity_mismatch',422)
    session.state='quarantined';await this.save(session)
    const directory=path.join(await shard(this.config.quarantineRoot,session.fileId),session.fileId)
    session.mime=await contentType(path.join(directory,'content.blob'))
    if(session.mime==='application/x-executable'){session.state='failed';session.error='executable_not_allowed';await this.save(session);return}
    // Recheck the exact sealed bytes even when recovering a lost finalize response.
    const hash=createHash('sha256');for await(const data of createReadStream(path.join(directory,'content.blob')))hash.update(data)
    if(hash.digest('hex')!==session.sha256)throw new AgentError('integrity_mismatch',422)
    session.state='scanning';await this.save(session)
    session.scan=await this.scanner(path.join(directory,'content.blob'),this.scanAbort.signal)
    if(!session.scan.clean){session.state='quarantined';session.error=`scan_${session.scan.code}`;await this.save(session);return}
    if(this.stopped)return
    let ready:Receipt
    try{ready=await this.readyStore.inspect(session.fileId)}catch(e){if(!(e instanceof AgentError)||e.status!==404)throw e;ready=await this.readyStore.receive(session.fileId,createReadStream(path.join(directory,'content.blob')),session.sha256,session.bytes)}
    if(ready.bytes!==session.bytes||ready.sha256!==session.sha256)throw new AgentError('integrity_mismatch',422)
    const readyDirectory=path.join(await shard(this.config.storageRoot,session.fileId),session.fileId)
    await this.atomicJSON(readyDirectory,'ready.json',{id:session.fileId,sha256:session.sha256,bytes:session.bytes,scan:session.scan})
    session.state='ready';delete session.error;await this.save(session)
  }
  async ready(id:string) {
    const receipt=await this.readyStore.inspect(id),directory=path.join(await shard(this.config.storageRoot,id),id)
    const marker=await this.safeJSON<{sha256:string;bytes:number;scan:ScanResult}>(path.join(directory,'ready.json'))
    if(marker.sha256!==receipt.sha256||marker.bytes!==receipt.bytes||marker.scan.clean!==true||marker.scan.code!=='clean')throw new AgentError('not_ready',409)
    return {receipt,directory}
  }
  async cancel(id:string) {
    if(this.jobs.has(id)||this.locks.has(id))throw new AgentError('session_busy',409)
    this.locks.add(id)
    try {
    const session=await this.load(id)
    if(session.state==='ready')throw new AgentError('session_busy',409)
    session.state='cancelled';await this.save(session);return {state:'cancelled'}
    }finally{this.locks.delete(id)}
  }
  stopAccepting(){this.accepting=false}
  async shutdown(force=false){this.accepting=false;if(force){this.stopped=true;this.scanAbort.abort()}await Promise.allSettled([...this.jobs.values()])}
}
