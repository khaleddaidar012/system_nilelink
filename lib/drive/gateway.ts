// Server transport only: never import from a client component.
export interface FileAgentEnvironment {
  FILE_AGENT_URL?: string; FILE_AGENT_CF_CLIENT_ID?: string; FILE_AGENT_CF_CLIENT_SECRET?: string; FILE_AGENT_HMAC_KEY?: string
}
export class DriveError extends Error {
  code:string;status:number
  constructor(code: string, status = 400) { super(code);this.code=code;this.status=status }
}
export function agentConfigured(env: FileAgentEnvironment): boolean {
  try {
    const url = new URL(env.FILE_AGENT_URL || '')
    return url.protocol === 'https:' && url.hostname === 'file-agent.nilelinklogistics.com' && url.port === '' && url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password &&
      !!env.FILE_AGENT_CF_CLIENT_ID && !!env.FILE_AGENT_CF_CLIENT_SECRET && /^[a-f0-9]{64}$/i.test(env.FILE_AGENT_HMAC_KEY || '')
  } catch { return false }
}
export async function digest(bytes: Uint8Array): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)), v => v.toString(16).padStart(2,'0')).join('')
}
export async function fileAgentHeaders(env: FileAgentEnvironment, method: string, target: string, bytes: Uint8Array) {
  const time = String(Date.now()), nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('')
  const hash = await digest(bytes)
  const keyBytes = Uint8Array.from((env.FILE_AGENT_HMAC_KEY || '').match(/../g) || [], value => parseInt(value,16))
  const key = await crypto.subtle.importKey('raw', keyBytes, {name:'HMAC',hash:'SHA-256'}, false, ['sign'])
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode([method,target,time,nonce,hash].join('\n')))
  const signature = Array.from(new Uint8Array(signed), n=>n.toString(16).padStart(2,'0')).join('')
  return {'x-agent-time':time,'x-agent-nonce':nonce,'x-agent-sha256':hash,'x-agent-signature':signature,
    'CF-Access-Client-Id':env.FILE_AGENT_CF_CLIENT_ID!,'CF-Access-Client-Secret':env.FILE_AGENT_CF_CLIENT_SECRET!}
}
export async function callFileAgent(env: FileAgentEnvironment, method: string, target: string, bytes = new Uint8Array(0), fetcher: typeof fetch = fetch): Promise<Response> {
  if (!agentConfigured(env)) throw new DriveError('AGENT_NOT_CONFIGURED',503)
  if (!/^\/v[12]\/[a-zA-Z0-9/?=&%_.-]+$/.test(target) || target.includes('..') || target.includes('shutdown') || bytes.byteLength > 4 * 1024 ** 2) throw new DriveError('INVALID_AGENT_REQUEST')
  let result: Response
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000)
  try {
    result = await fetcher(new URL(target, env.FILE_AGENT_URL), {method,headers:{...await fileAgentHeaders(env,method,target,bytes),...(method==='PUT'||method==='POST'?{'content-length':String(bytes.byteLength)}:{})},
      ...(method==='PUT'||method==='POST'?{body:bytes as BodyInit}:{}), redirect:'manual',cache:'no-store',signal:controller.signal})
  } catch { throw new DriveError('AGENT_UNAVAILABLE',503) }
  finally{clearTimeout(timer)}
  if (result.status>=300 && result.status<400 || [401,403].includes(result.status)) { await result.body?.cancel(); throw new DriveError('AGENT_AUTH_OR_NETWORK_ERROR',503) }
  return result
}
export async function agentJSON(response: Response, health = false): Promise<any> {
  const reader = response.body?.getReader(); let size=0, text=''; const decoder=new TextDecoder()
  if (!reader) throw new DriveError('AGENT_INVALID_RESPONSE',502)
  let expired=false
  const timer=setTimeout(()=>{expired=true;void reader.cancel().catch(()=>{})},15000)
  try {
    while (true) { const {done,value}=await reader.read(); if(done)break;size+=value.byteLength;if(size>2*1024**2)throw new DriveError('AGENT_INVALID_RESPONSE',502);text+=decoder.decode(value,{stream:true}) }
    if(expired)throw new DriveError('AGENT_UNAVAILABLE',503)
    const result=JSON.parse(text+decoder.decode())
    if (!response.ok && !(health && response.status===503 && ['Degraded','Offline'].includes(result?.status))) throw new DriveError(response.status===409?'TRANSFER_CONFLICT':response.status===507?'INSUFFICIENT_STORAGE':'AGENT_UNAVAILABLE',[409,413,422,507].includes(response.status)?response.status:503)
    return result
  } catch(error) { if(error instanceof DriveError)throw error;throw new DriveError('AGENT_INVALID_RESPONSE',502) }
  finally { clearTimeout(timer);await reader.cancel().catch(()=>{}) }
}
