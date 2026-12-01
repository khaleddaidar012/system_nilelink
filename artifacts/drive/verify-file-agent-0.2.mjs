// Run with Node 24 --env-file=<existing private env>. No service/config changes.
// Creates one small synthetic upload. Retains its IDs for inspection; no existing data is deleted.
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'

const deploymentFile=process.argv[2]||'E:\\NileLinkFiles\\Agent\\deployment.json'
let sessionId,fileId
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
try{
 const deployment=JSON.parse(await readFile(deploymentFile,'utf8'))
 if(!path.isAbsolute(deployment.release))throw Error('INVALID_DEPLOYMENT')
 const load=async name=>import(pathToFileURL(path.join(deployment.release,'dist','src',name)).href)
 const {loadConfig}=await load('config.js'),{signedHeaders}=await load('auth.js'),config=loadConfig()
 const request=async(method,target,bytes=Buffer.alloc(0),binary=false)=>{
  const response=await fetch(`http://127.0.0.1:${config.port}${target}`,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{...signedHeaders(config.key,method,target,hash(bytes)),...(['PUT','POST'].includes(method)?{'content-length':String(bytes.length)}:{})},...(['PUT','POST'].includes(method)?{body:bytes}:{})})
  if(!response.ok){await response.body?.cancel();throw Error('HTTP_'+response.status)}
  const data=Buffer.from(await response.arrayBuffer());if(data.length>16384)throw Error('RESPONSE_TOO_LARGE')
  return binary?{bytes:data,status:response.status}:JSON.parse(data.toString('utf8'))
 }
 const health=await request('GET','/v1/health')
 if(health.status!=='Online'||!/^0\.(?:[2-9]|[1-9]\d+)\./.test(health.version))throw Error('AGENT_0_2_ONLINE_REQUIRED')
 const denied=await fetch(`http://127.0.0.1:${config.port}/v1/health`,{redirect:'error',signal:AbortSignal.timeout(10000)})
 await denied.body?.cancel();if(denied.status!==401)throw Error('UNSIGNED_REQUEST_NOT_REJECTED')
 sessionId=randomUUID();fileId=randomUUID()
 const bytes=Buffer.from('NileLink Drive synthetic service test. No company data.\n'+sessionId+'\n','utf8'),sha256=hash(bytes)
 console.log(JSON.stringify({step:'synthetic-upload',agentVersion:health.version,sessionId,fileId,bytes:bytes.length,unsignedRejected:true}))
 await request('PUT',`/v2/uploads/${sessionId}`,Buffer.from(JSON.stringify({fileId,bytes:bytes.length,sha256})))
 await request('PUT',`/v2/uploads/${sessionId}/chunks/0`,bytes)
 await request('POST',`/v2/uploads/${sessionId}/finalize`)
 const deadline=Date.now()+180000
 let lastState=''
 while(Date.now()<deadline){
  const status=await request('GET',`/v2/uploads/${sessionId}`)
  if(status.state!==lastState){lastState=status.state;console.log(JSON.stringify({step:'state',state:status.state,scanCode:status.scan?.code||null}))}
  if(status.state==='failed'||status.error)throw Error('UPLOAD_'+(status.error||status.state))
  if(status.state==='ready'){
   if(status.scan?.clean!==true||status.scan.code!=='clean')throw Error('SCAN_NOT_CONFIRMED')
   const downloaded=await request('GET',`/v2/files/${fileId}/content`,undefined,true)
   if(!downloaded.bytes.equals(bytes)||hash(downloaded.bytes)!==sha256)throw Error('DOWNLOAD_MISMATCH')
   const partial=await request('GET',`/v2/files/${fileId}/content?range=bytes%3D0-7`,undefined,true)
   if(partial.status!==206||!partial.bytes.equals(bytes.subarray(0,8)))throw Error('RANGE_MISMATCH')
   console.log(JSON.stringify({result:'PASS',agentVersion:health.version,scanEngine:status.scan.engine,scanCode:status.scan.code,downloadVerified:true,rangeVerified:true,sessionId,fileId,testDataRetained:true}))
   process.exit(0)
  }
  await new Promise(resolve=>setTimeout(resolve,1000))
 }
 throw Error('SCAN_OR_FINALIZATION_TIMEOUT')
}catch(error){
 const code=error instanceof Error?error.message:'TEST_FAILED'
 console.error(JSON.stringify({result:'FAIL',code:/^[A-Za-z0-9_]+$/.test(code)?code:'TEST_FAILED',sessionId:sessionId||null,fileId:fileId||null}))
 process.exitCode=1
}
