import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,readFile,writeFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {fixture} from './fixture.mjs'
import {handleDrive} from '../../lib/drive/handler.ts'
import {callFileAgent,DriveError} from '../../lib/drive/gateway.ts'
import {startAgent} from '../../file-agent/dist/src/server.js'
import {loadConfig} from '../../file-agent/dist/src/config.js'
import {UploadEngine} from '../../components/admin/drive/upload-engine.ts'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
test('operator smoke helper exercises signed service upload/download against a real local agent (synthetic scanner)',async()=>integration(async f=>{
 const deployment=path.join(f.roots[2],'synthetic-deployment.json')
 await writeFile(deployment,JSON.stringify({release:path.resolve('file-agent')}))
 const output=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['artifacts/drive/verify-file-agent-0.2.mjs',deployment],{windowsHide:true,env:{SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,FILE_AGENT_STORAGE_ROOT:f.roots[0],FILE_AGENT_QUARANTINE_ROOT:f.roots[1],FILE_AGENT_LOG_ROOT:f.roots[2],FILE_AGENT_HMAC_KEY:f.config.key,FILE_AGENT_PORT:String(f.agent.server.address().port),FILE_AGENT_MIN_FREE_BYTES:'0'},stdio:['ignore','pipe','pipe']})
  let text='';child.stdout.on('data',data=>text+=data);child.stderr.on('data',data=>text+=data)
  const timer=setTimeout(()=>{child.kill();reject(Error('Synthetic smoke timeout'))},30000)
  child.once('error',error=>{clearTimeout(timer);reject(error)})
  child.once('exit',code=>{clearTimeout(timer);if(code!==0)reject(Error(text));else resolve(text)})
 })
 assert.ok(output.includes('"result":"PASS"'));assert.ok(output.includes('"rangeVerified":true'));assert.ok(!output.includes(f.config.key))
}))
async function integration(run){
 const base=await mkdtemp(path.join(os.tmpdir(),'nilelink-drive-e2e-')),f=fixture()
 let agent
 try{
  const roots=['storage','quarantine','logs'].map(n=>path.join(base,n));for(const dir of roots)await mkdir(dir)
  const config=loadConfig({FILE_AGENT_STORAGE_ROOT:roots[0],FILE_AGENT_QUARANTINE_ROOT:roots[1],FILE_AGENT_LOG_ROOT:roots[2],FILE_AGENT_HMAC_KEY:randomBytes(32).toString('hex'),FILE_AGENT_MIN_FREE_BYTES:'0'})
  agent=await startAgent(config,()=>{},0,async()=>({clean:true,engine:'Microsoft Defender',code:'clean',checkedAt:new Date().toISOString()}))
  const port=agent.server.address().port,env={FILE_AGENT_URL:'https://file-agent.nilelinklogistics.com',FILE_AGENT_HMAC_KEY:config.key,FILE_AGENT_CF_CLIENT_ID:'synthetic-access-id',FILE_AGENT_CF_CLIENT_SECRET:'synthetic-access-secret'}
  const gateway=(env,method,target,bytes)=>callFileAgent(env,method,target,bytes,async(_url,options)=>fetch(`http://127.0.0.1:${port}${target}`,options))
  const call=(who,method,input={},override={})=>{
   const headers={origin:'https://nilelink.test','content-type':'application/json'},params=method==='GET'||method==='PUT'?new URLSearchParams(input):null
   return handleDrive(new Request('https://nilelink.test/api/admin/drive'+(params?'?'+params:''),{method,headers,...(method==='POST'?{body:JSON.stringify(input)}:{})}),{db:f.db,session:{userId:f.ids[who],tokenType:'access'},env,gateway,...override})
  }
  const chunk=(who,id,bytes,override={})=>handleDrive(new Request(`https://nilelink.test/api/admin/drive?action=upload-chunk&id=${id}&index=0`,{method:'PUT',headers:{origin:'https://nilelink.test','x-drive-sha256':sha(bytes)},body:bytes}),{db:f.db,session:{userId:f.ids[who],tokenType:'access'},env,gateway,...override})
  const finish=async(id)=>{assert.equal((await call('alice','POST',{action:'upload-finalize',id})).status,200);for(let i=0;i<200;i++){const response=await call('alice','GET',{action:'upload-status',id}),data=await response.json();if(data.state==='ready'||data.state==='failed')return data;await new Promise(r=>setTimeout(r,15))}throw Error('Upload did not finish')}
  await run({...f,agent,config,env,gateway,call,chunk,finish,roots})
 }finally{if(agent)await agent.shutdown();f.close();await rm(base,{recursive:true,force:true})}
}
test('real app + SQLite + signed HTTP agent upload, scan contract, publication, preview/download and IDOR',async()=>integration(async f=>{
 const id=randomUUID(),bytes=Buffer.from('Private company test document\n')
 const create={action:'upload-create',requestId:id,name:'اختبار.txt',parentId:null,bytes:bytes.length,sha256:sha(bytes)}
 assert.equal((await f.call('alice','POST',create)).status,201)
 assert.equal((await f.call('alice','GET',{action:'download',id})).status,409)
 assert.equal((await f.chunk('bob',id,bytes)).status,404)
 assert.equal((await f.chunk('alice',id,bytes)).status,200)
 assert.equal((await f.chunk('alice',id,bytes)).status,200)
 assert.equal((await f.finish(id)).state,'ready')
 const download=await f.call('alice','GET',{action:'download',id});assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes)
 assert.equal((await f.call('bob','GET',{action:'download',id})).status,403)
 const preview=await f.call('alice','GET',{action:'preview',id});assert.equal(preview.status,200);assert.equal(preview.headers.get('content-type'),'text/plain');await preview.body.cancel()
 const row=JSON.parse(f.sqlite.prepare('SELECT data FROM drive_files WHERE id=?').get(id).data)
 assert.equal(row.state,'ready');assert.equal(row.sha256,sha(bytes));assert.ok(!JSON.stringify(row).includes(bytes.toString()))
 assert.equal((await f.call('alice','POST',create)).status,201)
 assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM drive_files').get().n,1)
}))

test('lost upload response reconciles same UUID; a database failure cannot expose uncommitted Ready metadata',async()=>integration(async f=>{
 const id=randomUUID(),bytes=Buffer.from('reconcile me'),create={action:'upload-create',requestId:id,name:'reconcile.txt',parentId:null,bytes:bytes.length,sha256:sha(bytes)}
 let lose=true
 const gateway=async(...args)=>{const response=await f.gateway(...args);if(lose&&args[1]==='PUT'&&args[2].endsWith(id)){lose=false;await response.body?.cancel();throw new DriveError('AGENT_UNAVAILABLE',503)}return response}
 assert.equal((await f.call('alice','POST',create,{gateway})).status,503)
 assert.equal((await f.call('alice','POST',create)).status,201)
 assert.equal((await f.chunk('alice',id,bytes)).status,200)
 await f.agent.sessions.finalize(id)
 for(let i=0;i<200;i++){if((await f.agent.sessions.status(id)).state==='ready')break;await new Promise(r=>setTimeout(r,15))}
 const broken={...f.db,async batch(){throw Error('synthetic database unavailable')}}
 assert.equal((await f.call('alice','GET',{action:'upload-status',id},{db:broken})).status,503)
 assert.equal(JSON.parse(f.sqlite.prepare('SELECT data FROM drive_files WHERE id=?').get(id).data).state,'uploading')
 const recovered=await(await f.call('alice','GET',{action:'upload-status',id})).json();assert.equal(recovered.state,'ready')
 assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM drive_files').get().n,1)
}))

test('type mismatch remains unavailable and quota rejection rolls back reservations/files together',async()=>integration(async f=>{
 const id=randomUUID(),bytes=Buffer.from('plain text masquerading as PDF')
 assert.equal((await f.call('admin','POST',{action:'set-quota',subjectType:'user',subjectId:f.ids.alice,limitBytes:1})).status,200)
 const create={action:'upload-create',requestId:id,name:'report.pdf',parentId:null,bytes:bytes.length,sha256:sha(bytes)}
 assert.equal((await f.call('alice','POST',create)).status,409)
 assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM drive_files').get().n,0)
 await f.call('admin','POST',{action:'set-quota',subjectType:'user',subjectId:f.ids.alice,limitBytes:100000})
 assert.equal((await f.call('alice','POST',create)).status,201);await f.chunk('alice',id,bytes)
 assert.equal((await f.finish(id)).state,'failed')
 assert.equal((await f.call('alice','GET',{action:'download',id})).status,409)
}))

test('replacement preserves the published version until scanned; archived versions can be restored',async()=>integration(async f=>{
 const id=randomUUID(),first=Buffer.from('first version'),next=Buffer.from('second version')
 const upload=async(requestId,bytes,targetId)=>{
  assert.equal((await f.call('alice','POST',{action:'upload-create',requestId,name:'versions.txt',parentId:null,bytes:bytes.length,sha256:sha(bytes),...(targetId?{targetId}:{})})).status,201)
  assert.equal((await f.chunk('alice',requestId,bytes)).status,200)
 }
 await upload(id,first);await f.finish(id)
 const replacement=randomUUID();await upload(replacement,next,id)
 assert.deepEqual(Buffer.from(await(await f.call('alice','GET',{action:'download',id})).arrayBuffer()),first)
 await f.finish(replacement)
 assert.deepEqual(Buffer.from(await(await f.call('alice','GET',{action:'download',id})).arrayBuffer()),next)
 const versions=await(await f.call('alice','GET',{action:'versions',id})).json();assert.equal(versions.versions.length,1)
 const row=f.sqlite.prepare('SELECT revision FROM drive_files WHERE id=?').get(id)
 assert.equal((await f.call('alice','POST',{action:'restore-version',id,revision:row.revision,versionId:versions.versions[0].id})).status,200)
 assert.deepEqual(Buffer.from(await(await f.call('alice','GET',{action:'download',id})).arrayBuffer()),first)
}))

test('password links are staff-bound, limited and immediately revoked for existing tickets',async()=>integration(async f=>{
 const id=randomUUID(),bytes=Buffer.from('shared document')
 await f.call('alice','POST',{action:'upload-create',requestId:id,name:'share.txt',parentId:null,bytes:bytes.length,sha256:sha(bytes)});await f.chunk('alice',id,bytes);await f.finish(id)
 const row=f.sqlite.prepare('SELECT revision FROM drive_files WHERE id=?').get(id)
 const response=await f.call('alice','POST',{action:'create-link',id,revision:row.revision,expiresInHours:1,maxUses:1,allowDownload:true,password:'test-password-only'})
 assert.equal(response.status,201);const link=await response.json(),token=link.fragment.slice(6)
 assert.equal((await f.call('bob','POST',{action:'open-link',token,password:'incorrect'})).status,403)
 const opened=await f.call('bob','POST',{action:'open-link',token,password:'test-password-only'});assert.equal(opened.status,200);const {ticket}=await opened.json()
 assert.equal((await f.call('alice','GET',{action:'download',id,shareTicket:ticket})).status,403)
 const download=await f.call('bob','GET',{action:'download',id,shareTicket:ticket});assert.equal(download.status,200);await download.body.cancel()
 assert.equal((await f.call('bob','POST',{action:'open-link',token,password:'test-password-only'})).status,403)
 assert.equal((await f.call('alice','POST',{action:'revoke-link',linkId:link.id})).status,200)
 assert.equal((await f.call('bob','GET',{action:'download',id,shareTicket:ticket})).status,403)
}))

test('permanent deletion retains a copied blob until its last live reference is deleted',async()=>integration(async f=>{
 const id=randomUUID(),bytes=Buffer.from('shared physical object')
 await f.call('alice','POST',{action:'upload-create',requestId:id,name:'source.txt',parentId:null,bytes:bytes.length,sha256:sha(bytes)});await f.chunk('alice',id,bytes);await f.finish(id)
 const revision=()=>f.sqlite.prepare('SELECT revision FROM drive_files WHERE id=?').get(id).revision
 const copy=await(await f.call('alice','POST',{action:'copy',id,revision:revision(),parentId:null,name:'copy.txt'})).json();assert.ok(copy.id)
 assert.equal((await f.call('alice','POST',{action:'trash',id,revision:revision()})).status,200)
 const deleted=await f.call('admin','POST',{action:'permanent-delete',id,revision:revision(),confirm:true});assert.equal(deleted.status,200)
 const download=await f.call('alice','GET',{action:'download',id:copy.id});assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes)
 assert.equal((await f.call('alice','GET',{action:'download',id})).status,404)
}))

test('browser upload engine reconciles an actually stored chunk after response loss without duplicating it',async()=>integration(async f=>{
 const realFetch=globalThis.fetch,priorWindow=globalThis.window
 globalThis.window=new EventTarget()
 let lose=true,chunkRequests=0,storageUnavailable=false
 globalThis.fetch=async(url,options={})=>{
  if(typeof url!=='string'||!url.startsWith('/api/admin/drive'))return realFetch(url,options)
  const headers=new Headers(options.headers);headers.set('origin','https://nilelink.test')
  const request=new Request('https://nilelink.test'+url,{...options,headers})
  const response=await handleDrive(request,{db:f.db,session:{userId:f.ids.alice,tokenType:'access'},env:f.env,gateway:f.gateway})
  if(options.method==='PUT'){chunkRequests++;if(lose){lose=false;await response.body?.cancel();throw Error('Synthetic lost response after actual write')}}
  return response
 }
 let engine
 try{
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Upload engine timeout')),30000)
   engine=new UploadEngine(f.ids.alice,jobs=>{const job=jobs[0];if(job?.state==='Completed'){clearTimeout(timer);resolve()}else if(job?.state==='Failed'){clearTimeout(timer);reject(Error(job.error))}},()=>{storageUnavailable=true})
   engine.enqueue(new File([Buffer.alloc(4*1024**2+15,97)],'engine.txt'),null)
  })
  assert.equal(chunkRequests,2)
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM drive_files WHERE state='ready'").get().n,1)
  assert.equal(storageUnavailable,true,'Node has no browser IndexedDB: persistence must report unavailable, not fake success')
 }finally{engine?.stop();globalThis.fetch=realFetch;globalThis.window=priorWindow}
}))
