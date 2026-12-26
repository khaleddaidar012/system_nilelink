import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {openSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
const cwd=fileURLToPath(new URL('../',import.meta.url))
const url='http://localhost:8181/'
const log=join(tmpdir(),'nilelink-metro.log')
async function ready(){
  let res
  try {res=await fetch(url,{signal:AbortSignal.timeout(3000)})}catch{return false}
  const html=await res.text()
  if(!res.ok || !html.includes('NileLink')) throw Error('Port 8181 did not serve NileLink. Check '+log)
  return true
}
if(!await ready()){
  const fd=openSync(log,'w')
  const server=spawn(process.execPath,['node_modules/expo/bin/cli','start','--localhost','--port','8181'],{
    cwd,windowsHide:true,detached:true,stdio:['ignore',fd,fd],
    env:{...process.env,EXPO_NO_TELEMETRY:'1',EXPO_OFFLINE:'1'}
  })
  server.unref()
  for(let i=0;i<90&&!await ready();i++){
    if(server.exitCode!==null || i===89)throw Error('Metro unavailable. Check '+log)
    await delay(1000)
  }
}
console.log(url)
if(!process.argv.includes('--no-open')){
  const [cmd,args]=process.platform==='win32'?['rundll32.exe',['url.dll,FileProtocolHandler',url]]:[process.platform==='darwin'?'open':'xdg-open',[url]]
  spawn(cmd,args,{detached:true,stdio:'ignore',windowsHide:true}).unref()
}
