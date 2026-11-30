import {spawn} from 'node:child_process'
import {lstat,readdir} from 'node:fs/promises'
import path from 'node:path'
import {plainDirectory} from './paths.js'
export type ScanResult = {clean:boolean;engine:'Microsoft Defender';code:'clean'|'unavailable'|'rejected'|'timeout';checkedAt:string}
export type Scanner = (file:string,signal?:AbortSignal)=>Promise<ScanResult>
export async function defenderScan(file:string,signal?:AbortSignal):Promise<ScanResult> {
  const result=(code:ScanResult['code']):ScanResult=>({clean:code==='clean',engine:'Microsoft Defender',code,checkedAt:new Date().toISOString()})
  if(signal?.aborted||process.platform!=='win32')return result('unavailable')
  const candidates:string[]=[]
  if(process.env.FILE_AGENT_DEFENDER_EXE)candidates.push(process.env.FILE_AGENT_DEFENDER_EXE)
  else {
    const programData=process.env.ProgramData, programFiles=process.env.ProgramFiles
    if(programData) {
      const platform=path.join(programData,'Microsoft','Windows Defender','Platform')
      try { for(const name of (await readdir(platform)).filter(n=>/^\d[\d.\-]+$/.test(n)).sort().reverse().slice(0,10)) candidates.push(path.join(platform,name,'MpCmdRun.exe')) } catch {}
    }
    if(programFiles)candidates.push(path.join(programFiles,'Windows Defender','MpCmdRun.exe'))
  }
  let executable:string|undefined
  for(const candidate of candidates)try {
    if(!path.isAbsolute(candidate)||path.basename(candidate).toLowerCase()!=='mpcmdrun.exe')continue
    await plainDirectory(path.dirname(candidate));const st=await lstat(candidate)
    if(st.isFile()&&!st.isSymbolicLink()){executable=candidate;break}
  }catch{}
  if(!executable)return result('unavailable')
  return new Promise(resolve=>{
    // No shell, original filenames or user arguments. Never remediate/delete a blob.
    const child=spawn(executable!,['-Scan','-ScanType','3','-File',file,'-DisableRemediation'],{windowsHide:true,stdio:'ignore'})
    let timedOut=false
    const abort=()=>{timedOut=true;child.kill()}
    signal?.addEventListener('abort',abort,{once:true})
    if(signal?.aborted)abort()
    const timer=setTimeout(()=>{timedOut=true;child.kill()},120000)
    const clear=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
    child.once('error',()=>{clear();resolve(result('unavailable'))})
    child.once('exit',code=>{clear();resolve(result(timedOut?'timeout':code===0?'clean':'rejected'))})
  })
}
