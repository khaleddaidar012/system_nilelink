import {fixture} from './fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import {handleDrive} from '../../lib/drive/handler.ts'
import {canDrive} from '../../lib/drive/permissions.ts'
import {fileAgentHeaders,callFileAgent,agentJSON} from '../../lib/drive/gateway.ts'
import {signature} from '../../file-agent/dist/src/auth.js'
import {reviewedBackupSchema} from '../../scripts/d1/backup-schema.mjs'
import {driveSchema,driveTables} from '../../lib/drive/schema.mjs'



test('all existing D1 migrations plus Drive apply without changing users or seeding grants',()=>{
 const f=fixture();try{assert.equal(f.sqlite.prepare('SELECT count(*) AS count FROM drive_files').get().count,0);assert.equal(f.sqlite.prepare('SELECT count(*) AS count FROM users').get().count,4)}finally{f.close()}
 assert.equal(canDrive({role:'staff',status:'active',staffPermissions:{}},'access'),false)
 assert.equal(canDrive({role:'customer',status:'active',staffPermissions:{drive:{access:true,admin:true}}},'access'),false)
 assert.equal(canDrive({role:'super_admin',status:'active',staffPermissions:{readOnly:true}},'upload'),false)
})

test('reviewed backup schemas extend the old snapshot with all 14 Drive tables and reject unknown DDL',()=>{
 const f=fixture()
 try{
  const ddl=f.sqlite.prepare("SELECT sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all().map(row=>row.sql)
  const tables=f.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(({name})=>({name,columns:f.sqlite.prepare(`PRAGMA table_xinfo(${name})`).all().filter(column=>column.hidden===0).map(column=>column.name)}))
  const normalize=sql=>sql.replace(/\s+/g,' ').trim(),legacy={ddl:ddl.filter(sql=>!driveSchema.some(entry=>normalize(entry)===normalize(sql))),tables:tables.filter(table=>!driveTables.includes(table.name))}
  const upgraded=reviewedBackupSchema(legacy,ddl)
  assert.equal(upgraded.tables.length,41)
  assert.deepEqual(upgraded.tables.find(table=>table.name==='drive_rate_windows').columns,['id','userId','bucket','count'])
  assert.equal(reviewedBackupSchema(upgraded,legacy.ddl).tables.length,27)
  assert.throws(()=>reviewedBackupSchema(upgraded,[...ddl,'CREATE TABLE unknown_extra(id TEXT)']),/Schema mismatch/)
 }finally{f.close()}
})

test('central WebCrypto signature matches installed v1 protocol byte for byte and sends Access headers',async()=>{
 const env={FILE_AGENT_URL:'https://file-agent.nilelinklogistics.com',FILE_AGENT_HMAC_KEY:'ab'.repeat(32),FILE_AGENT_CF_CLIENT_ID:'synthetic-id',FILE_AGENT_CF_CLIENT_SECRET:'synthetic-secret'}
 const body=new TextEncoder().encode('actual bytes'),headers=await fileAgentHeaders(env,'PUT','/v1/quarantine/'+randomUUID(),body)
 const target='/v1/health',healthHeaders=await fileAgentHeaders(env,'GET',target,new Uint8Array())
 assert.equal(healthHeaders['x-agent-signature'],signature(env.FILE_AGENT_HMAC_KEY,'GET',target,healthHeaders['x-agent-time'],healthHeaders['x-agent-nonce'],createHash('sha256').update('').digest('hex')))
 assert.equal(headers['CF-Access-Client-Id'],'synthetic-id');assert.equal(headers['CF-Access-Client-Secret'],'synthetic-secret')
 let calls=0
 await assert.rejects(callFileAgent(env,'GET',target,undefined,async(_url,opts)=>{calls++;assert.equal(opts.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://evil.test'}})}),/AGENT_AUTH_OR_NETWORK_ERROR/)
 assert.equal(calls,1)
 assert.equal((await agentJSON(Response.json({status:'Degraded'},{status:503}),true)).status,'Degraded')
})

test('current-state user permissions and status are reread; cross-origin mutations are denied',async()=>{
 const f=fixture();try{
  assert.equal((await f.call('designer','GET')).status,403)
  assert.equal((await f.call('alice','GET')).status,200)
  f.sqlite.prepare("UPDATE users SET data=json_set(data,'$.staffPermissions.drive.access',json('false')),revision=revision+1 WHERE id=?").run(f.ids.alice)
  assert.equal((await f.call('alice','GET')).status,403)
  const res=await handleDrive(new Request('https://nilelink.test/api/admin/drive',{method:'POST',headers:{origin:'https://evil.test'},body:'{}'}),{db:f.db,session:{userId:f.ids.admin,tokenType:'access'}})
  assert.equal(res.status,403)
  const status=await(await f.call('admin','GET')).json();assert.equal(status.configured,false);assert.equal(status.status,'Unavailable');assert.equal(status.storage,null)
 }finally{f.close()}
})

test('folder ownership, internal grants, stale revisions, trash and restore use real guarded transactions',async()=>{
 const f=fixture();try{
  const id=randomUUID(),payload={action:'folder',name:'ملفات الشركة',parentId:null,requestId:id}
  assert.equal((await f.call('alice','POST',payload)).status,201)
  assert.equal((await f.call('alice','POST',payload)).status,200)
  assert.equal((await f.call('bob','GET',{action:'details',id})).status,403)
  assert.equal((await f.call('alice','POST',{action:'share',id,revision:0,subjectType:'user',subjectId:f.ids.bob,rights:['view']})).status,200)
  assert.equal((await f.call('bob','GET',{action:'details',id})).status,200)
  assert.equal((await f.call('bob','POST',{action:'rename',id,revision:0,name:'hijacked'})).status,403)
  assert.equal((await f.call('alice','POST',{action:'rename',id,revision:0,name:'Documents'})).status,200)
  assert.equal((await f.call('alice','POST',{action:'rename',id,revision:0,name:'Stale'})).status,409)
  assert.equal((await f.call('alice','POST',{action:'trash',id,revision:1})).status,200)
  assert.equal((await f.call('alice','GET',{action:'details',id})).status,200)
  assert.equal((await f.call('alice','POST',{action:'restore',id,revision:2})).status,200)
  assert.ok(f.sqlite.prepare('SELECT count(*) AS n FROM drive_activity_logs').get().n>=5)
 }finally{f.close()}
})

test('upload-only folder cannot list another employee files; folder cycles fail',async()=>{
 const f=fixture();try{
  const parent=randomUUID(),child=randomUUID()
  await f.call('alice','POST',{action:'folder',name:'Deposit',parentId:null,requestId:parent})
  await f.call('alice','POST',{action:'folder',name:'Child',parentId:parent,requestId:child})
  await f.call('alice','POST',{action:'share',id:parent,revision:0,subjectType:'user',subjectId:f.ids.bob,rights:['upload']})
  const list=await(await f.call('bob','GET',{action:'list',parent})).json()
  assert.equal(list.entries.length,0)
  assert.equal((await f.call('alice','POST',{action:'move',id:parent,revision:0,parentId:child})).status,409)
 }finally{f.close()}
})

test('Drive migration preserves existing schema and populated records for application rollback', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys=ON')
    const directory = 'migrations/d1'
    const migrations = readdirSync(directory).filter(name => name.endsWith('.sql')).sort()
    for (const name of migrations.filter(name => name !== '0013_drive.sql')) {
      db.exec(readFileSync(directory + '/' + name, 'utf8'))
    }
    const id = '111111111111111111111111'
    const user = { _id: id, role: 'staff', status: 'active', email: 'rollback@test.invalid' }
    db.prepare('INSERT INTO users(id,data,revision) VALUES(?,?,?)').run(id, JSON.stringify(user), 7)
    const readUser = () => db.prepare('SELECT data,revision FROM users WHERE id=?').get(id)
    const schema = () => db.prepare("SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
    const existing = schema()
    const before = readUser()
    db.exec('BEGIN')
    db.exec(readFileSync(directory + '/0013_drive.sql', 'utf8'))
    db.exec('COMMIT')

    const added = schema()
    const existingNames = new Set(existing.map(row => row.name))
    assert.deepEqual(added.filter(row => existingNames.has(row.name)), existing)
    assert.deepEqual(readUser(), before)
    assert.equal(db.prepare("SELECT count(*) AS count FROM sqlite_schema WHERE type='table' AND name LIKE 'drive_%'").get().count, 14)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  } finally {
    db.close()
  }
})
