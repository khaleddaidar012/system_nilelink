import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {randomUUID,createHash,randomBytes} from 'node:crypto'
import {SessionStore} from '../src/sessions.js'
import {loadConfig,type Config} from '../src/config.js'
import type {Scanner} from '../src/scan.js'
import {startAgent} from '../src/server.js'
import {signedHeaders} from '../src/auth.js'
import {spawn,type ChildProcess} from 'node:child_process'
import {once} from 'node:events'
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex')
async function* body(bytes:Buffer){yield bytes}
const clean:Scanner=async()=>({clean:true,engine:'Microsoft Defender',code:'clean',checkedAt:new Date().toISOString()})
async function fixture(run:(config:Config)=>Promise<void>){
 const base=await mkdtemp(path.join(os.tmpdir(),'nilelink-resume-test-'))
 try{
  const roots=['data','quarantine','logs'].map(p=>path.join(base,p));for(const root of roots)await mkdir(root)
  await run(loadConfig({FILE_AGENT_STORAGE_ROOT:roots[0],FILE_AGENT_QUARANTINE_ROOT:roots[1],FILE_AGENT_LOG_ROOT:roots[2],FILE_AGENT_HMAC_KEY:randomBytes(32).toString('hex'),FILE_AGENT_MIN_FREE_BYTES:'0'}))
 }finally{await rm(base,{recursive:true,force:true})}
}
async function settled(store:SessionStore,id:string){
 for(let i=0;i<200;i++){const result=await store.status(id);if(result.state==='failed')throw Error('Finalization failed: '+result.error);if(['ready','quarantined'].includes(result.state)&&result.scan)return result;await new Promise(r=>setTimeout(r,20))}
 throw Error('Finalization did not finish')
}
test('persistent chunks survive a fresh agent instance, duplicate replay is idempotent and corruption rejected',async()=>fixture(async config=>{
 const id=randomUUID(),fileId=randomUUID(),first=Buffer.alloc(4*1024**2,21),last=Buffer.from('tail'),hashAll=createHash('sha256').update(first).update(last).digest('hex')
 const store=new SessionStore(config,clean);await store.initialize();await store.create(id,{fileId,bytes:first.length+last.length,sha256:hashAll})
 await store.chunk(id,0,body(first),hash(first),first.length)
 assert.equal((await store.chunk(id,0,body(first),hash(first),first.length)).replayed,true)
 await assert.rejects(store.chunk(id,0,body(Buffer.alloc(first.length,22)),hash(Buffer.alloc(first.length,22)),first.length),/chunk_conflict/)
 const recovered=new SessionStore(config,clean);await recovered.initialize()
 assert.equal((await recovered.status(id)).confirmedBytes,first.length)
 await recovered.chunk(id,1,body(last),hash(last),last.length)
 await recovered.finalize(id);assert.equal((await settled(recovered,id)).state,'ready')
 const ready=await recovered.ready(fileId);assert.equal(ready.receipt.sha256,hashAll)
 await recovered.shutdown()
}))

test('missing scanner and a rejected scan never produce downloadable Ready bytes',async()=>fixture(async config=>{
 for(const code of ['unavailable','rejected'] as const){
  const scanner:Scanner=async()=>({clean:false,engine:'Microsoft Defender',code,checkedAt:new Date().toISOString()})
  const store=new SessionStore(config,scanner);await store.initialize();const id=randomUUID(),fileId=randomUUID(),bytes=Buffer.from('not approved by scanner')
  await store.create(id,{fileId,bytes:bytes.length,sha256:hash(bytes)});await store.chunk(id,0,body(bytes),hash(bytes),bytes.length);await store.finalize(id)
  const result=await settled(store,id);assert.equal(result.state,'quarantined');assert.equal(result.scan?.clean,false)
  await assert.rejects(store.ready(fileId));await store.shutdown()
 }
}))

test('a streamed file larger than 100 MiB verifies exactly with bounded input chunks',async()=>fixture(async config=>{
 const chunk=Buffer.alloc(4*1024**2,73),tail=Buffer.from('large-file-end'),count=26,total=chunk.length*count+tail.length
 const digest=createHash('sha256');for(let i=0;i<count;i++)digest.update(chunk);digest.update(tail)
 const sha256=digest.digest('hex'),id=randomUUID(),fileId=randomUUID(),store=new SessionStore(config,clean);await store.initialize()
 await store.create(id,{fileId,bytes:total,sha256})
 for(let i=0;i<count;i++)await store.chunk(id,i,body(chunk),hash(chunk),chunk.length)
 await store.chunk(id,count,body(tail),hash(tail),tail.length)
 await store.finalize(id)
 const result=await settled(store,id);assert.equal(result.state,'ready');assert.equal(result.bytes,total)
 assert.equal((await store.ready(fileId)).receipt.sha256,sha256);await store.shutdown()
}))

test('session identity conflicts, missing parts and cancelled sessions fail closed',async()=>fixture(async config=>{
 const store=new SessionStore(config,clean);await store.initialize();const id=randomUUID(),fileId=randomUUID(),bytes=Buffer.from('abc')
 await store.create(id,{fileId,bytes:3,sha256:hash(bytes)})
 await assert.rejects(store.create(id,{fileId,bytes:4,sha256:hash(bytes)}),/session_conflict/)
 await assert.rejects(store.finalize(id),/missing_chunks/)
 await store.cancel(id);await assert.rejects(store.chunk(id,0,body(bytes),hash(bytes),3),/session_expired_or_closed/)
}))

test('v2 HTTP serves scanned Ready bytes, bounded ranges, and rejects tunnel-looking shutdown',async()=>fixture(async config=>{
 const agent=await startAgent(config,()=>{},0,clean),port=(agent.server.address() as {port:number}).port,origin=`http://127.0.0.1:${port}`
 const send=async(method:string,target:string,bytes=Buffer.alloc(0),extra={})=>fetch(origin+target,{method,headers:{...signedHeaders(config.key,method,target,hash(bytes)),...extra},...(method==='POST'||method==='PUT'?{body:bytes}:{} )})
 try{
  const id=randomUUID(),fileId=randomUUID(),bytes=Buffer.from('safe ranged bytes')
  assert.equal((await send('PUT','/v2/uploads/'+id,Buffer.from(JSON.stringify({fileId,bytes:bytes.length,sha256:hash(bytes)})))).status,201)
  assert.equal((await send('GET',`/v2/files/${fileId}/content`)).status,404)
  assert.equal((await send('PUT',`/v2/uploads/${id}/chunks/0`,bytes)).status,200)
  assert.equal((await send('POST',`/v2/uploads/${id}/finalize`)).status,202)
  await settled(agent.sessions,id)
  const full=await send('GET',`/v2/files/${fileId}/content`);assert.equal(full.status,200);assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes)
  const partial=await send('GET',`/v2/files/${fileId}/content?range=bytes%3D2-5`);assert.equal(partial.status,206);assert.deepEqual(Buffer.from(await partial.arrayBuffer()),bytes.subarray(2,6))
  const denied=await send('POST','/v1/admin/shutdown',undefined,{'cf-connecting-ip':'192.0.2.1'});assert.equal(denied.status,403)
  assert.equal((await send('GET','/v1/health')).status,200)
  const cleanup=await send('POST','/v2/maintenance/cleanup',Buffer.from(JSON.stringify({dryRun:true,limit:20})));assert.equal(cleanup.status,200);assert.equal((await cleanup.json() as {dryRun:boolean}).dryRun,true)
 }finally{await agent.shutdown()}
}))

test('a killed agent process resumes sealed chunks after a real process restart',async()=>fixture(async config=>{
 const script=`import {startAgent} from ${JSON.stringify(new URL('../src/server.js',import.meta.url).href)};const config=JSON.parse(process.env.SYNTHETIC_AGENT_CONFIG);const agent=await startAgent(config,()=>{},0,async()=>({clean:true,engine:'Microsoft Defender',code:'clean',checkedAt:new Date().toISOString()}));console.log(agent.server.address().port);`
 const launch=async()=>{
  const child=spawn(process.execPath,['--input-type=module','-e',script],{env:{...process.env,SYNTHETIC_AGENT_CONFIG:JSON.stringify(config)},windowsHide:true,stdio:['ignore','pipe','pipe']})
  const port=await new Promise<number>((resolve,reject)=>{
   const timer=setTimeout(()=>{child.kill();reject(Error('Synthetic agent startup timeout'))},15000)
   child.once('error',error=>{clearTimeout(timer);reject(error)})
   child.stdout.once('data',data=>{clearTimeout(timer);const port=Number(data.toString().trim());if(!Number.isInteger(port))reject(Error('Invalid synthetic port'));else resolve(port)})
   child.once('exit',()=>{clearTimeout(timer);reject(Error('Synthetic agent exited before startup'))})
  });return {child,port}
 }
 const stop=async(child:ChildProcess)=>{if(child.exitCode!==null)return;const exited=once(child,'exit');child.kill('SIGKILL');await exited}
 let running=await launch()
 const send=async(method:string,target:string,bytes=Buffer.alloc(0))=>fetch(`http://127.0.0.1:${running.port}`+target,{method,headers:signedHeaders(config.key,method,target,hash(bytes)),...(method==='PUT'||method==='POST'?{body:bytes}:{})})
 try{
  const id=randomUUID(),fileId=randomUUID(),bytes=Buffer.from('survives an operating-system process termination')
  assert.equal((await send('PUT',`/v2/uploads/${id}`,Buffer.from(JSON.stringify({fileId,bytes:bytes.length,sha256:hash(bytes)})))).status,201)
  assert.equal((await send('PUT',`/v2/uploads/${id}/chunks/0`,bytes)).status,200)
  await stop(running.child);running=await launch()
  const status=await(await send('GET',`/v2/uploads/${id}`)).json() as {confirmedBytes:number};assert.equal(status.confirmedBytes,bytes.length)
  assert.equal((await send('POST',`/v2/uploads/${id}/finalize`)).status,202)
  for(let index=0;index<200;index++){const response=await send('GET',`/v2/files/${fileId}/content`);if(response.status===200){assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);return}await response.body?.cancel();await new Promise(resolve=>setTimeout(resolve,25))}
  throw Error('Restarted finalization did not publish')
 }finally{await stop(running.child)}
}))
