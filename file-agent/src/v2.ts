import type {IncomingMessage,ServerResponse} from 'node:http'
import {createHash} from 'node:crypto'
import {open,lstat} from 'node:fs/promises'
import {constants} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import path from 'node:path'
import {AgentError} from './paths.js'
import {SessionStore} from './sessions.js'
import {emptyHash} from './auth.js'
export async function handleV2(sessions:SessionStore,req:IncomingMessage,res:ServerResponse,hash:string):Promise<void> {
  const raw=req.url!,method=req.method!,url=new URL(raw,'http://127.0.0.1')
  if(!['GET','PUT','POST','DELETE'].includes(method))throw new AgentError('method_not_allowed',405)
  if(['GET','DELETE'].includes(method)&&(hash!==emptyHash||Number(req.headers['content-length']??0)!==0||req.headers['transfer-encoding']))throw new AgentError('unexpected_body')
  const json=(status:number,data:unknown)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff','connection':'close'});res.end(JSON.stringify(data))}
  const body=async()=>{
    const declared=Number(req.headers['content-length']);if(!Number.isSafeInteger(declared)||declared<0||declared>8192||req.headers['transfer-encoding'])throw new AgentError('invalid_body',413)
    const buffers:Buffer[]=[];let bytes=0;const digest=createHash('sha256')
    for await(const value of req){bytes+=value.length;if(bytes>8192)throw new AgentError('invalid_body',413);digest.update(value);buffers.push(value)}
    if(bytes!==declared||digest.digest('hex')!==hash)throw new AgentError('integrity_mismatch',422)
    try{return bytes?JSON.parse(Buffer.concat(buffers).toString('utf8')):{}}catch{throw new AgentError('invalid_body')}
  }
  const session=/^\/v2\/uploads\/([a-f0-9-]{36})$/.exec(raw),chunk=/^\/v2\/uploads\/([a-f0-9-]{36})\/chunks\/(\d{1,6})$/.exec(raw)
  const finalize=/^\/v2\/uploads\/([a-f0-9-]{36})\/finalize$/.exec(raw)
  const content=/^\/v2\/files\/([a-f0-9-]{36})\/content$/.exec(url.pathname)
  const object=/^\/v2\/files\/([a-f0-9-]{36})$/.exec(raw)
  if(raw==='/v2/storage'&&method==='GET'){json(200,await sessions.metrics());return}
  if(raw==='/v2/maintenance/cleanup'&&method==='POST'){const input=await body();json(200,await sessions.cleanup(input.dryRun!==false,input.limit??20,input.ids));return}
  if(object&&method==='DELETE'){json(200,await sessions.remove(object[1]));return}
  if(object&&method==='GET'){const {receipt}=await sessions.ready(object[1]);json(200,{...receipt,state:'ready'});return}
  if(session&&method==='PUT'){json(201,await sessions.create(session[1],await body()));return}
  if(session&&method==='GET'){json(200,await sessions.status(session[1]));return}
  if(session&&method==='DELETE'){json(200,await sessions.cancel(session[1]));return}
  if(chunk&&method==='PUT') {
    const size=Number(req.headers['content-length'])
    if(!Number.isSafeInteger(size)||size<1||size>4*1024**2||req.headers['transfer-encoding'])throw new AgentError('invalid_chunk',413)
    json(200,await sessions.chunk(chunk[1],Number(chunk[2]),req,hash,size));return
  }
  if(finalize&&method==='POST'){await body();json(202,await sessions.finalize(finalize[1]));return}
  if(content&&method==='GET') {
    const {receipt,directory}=await sessions.ready(content[1]);let start=0,end=receipt.bytes-1,partial=false
    const requested=url.searchParams.get('range')
    if([...url.searchParams.keys()].some(key=>key!=='range'))throw new AgentError('invalid_range',416)
    if(requested){
      const match=/^bytes=(\d*)-(\d*)$/.exec(requested)
      if(!match||!match[1]&&!match[2])throw new AgentError('invalid_range',416)
      if(!match[1]){const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<1)throw new AgentError('invalid_range',416);start=Math.max(0,receipt.bytes-suffix)}
      else {start=Number(match[1]);if(match[2])end=Math.min(Number(match[2]),end)}
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||start>=receipt.bytes)throw new AgentError('invalid_range',416)
      partial=true
    }
    const file=path.join(directory,'content.blob'),st=await lstat(file)
    if(st.isSymbolicLink()||!st.isFile()||st.nlink!==1)throw new AgentError('unsafe_object',503)
    const handle=await open(file,constants.O_RDONLY)
    try {
      const actual=await handle.stat();if(!actual.isFile()||actual.nlink!==1||actual.size!==receipt.bytes)throw new AgentError('invalid_object',503)
      res.writeHead(partial?206:200,{'content-type':'application/octet-stream','content-disposition':'attachment','cache-control':'no-store','x-content-type-options':'nosniff',
        'accept-ranges':'bytes','content-length':String(end-start+1),'etag':`"${receipt.sha256}"`,...(partial?{'content-range':`bytes ${start}-${end}/${receipt.bytes}`}:{})})
      await pipeline(handle.createReadStream({start,end,autoClose:false}),res)
    }finally{await handle.close()}
    return
  }
  throw new AgentError('not_found',404)
}
