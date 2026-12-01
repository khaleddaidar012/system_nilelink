import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {randomUUID,createHash} from 'node:crypto'
import {backup,restore,verifySnapshot,publishVerification} from '../../scripts/drive/backup.mjs'
import {readDriveBackupStatus} from '../../backup-agent/src/services/drive-monitor.service.ts'
test('quiesced snapshot restores real bytes and metadata; single-file restore and corruption rejection',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'nilelink-drive-restore-'))
 try{
  const id=randomUUID(),bytes=Buffer.from('Synthetic restore verification\n'),sha256=createHash('sha256').update(bytes).digest('hex'),storage=path.join(root,'storage'),object=path.join(storage,id.slice(0,2),id.slice(2,4),id)
  await mkdir(object,{recursive:true});await writeFile(path.join(object,'content.blob'),bytes)
  await writeFile(path.join(object,'receipt.json'),JSON.stringify({bytes:bytes.length,sha256}))
  await writeFile(path.join(object,'ready.json'),JSON.stringify({bytes:bytes.length,sha256,scan:{clean:true,code:'clean'}}))
  const data=JSON.stringify({storageId:id,bytes:bytes.length,sha256})
  const sql="CREATE TABLE drive_files(id TEXT, data TEXT, state TEXT); CREATE TABLE drive_file_versions(fileId TEXT,data TEXT,state TEXT); INSERT INTO drive_files VALUES('synthetic','"+data+"','ready');"
  const sqlFile=path.join(root,'metadata.sql');await writeFile(sqlFile,sql)
  await assert.rejects(backup({sqlFile,storageRoot:storage,destination:path.join(root,'rejected')}),/QUIESCED/)
  const snapshot=path.join(root,'snapshot');assert.equal((await backup({sqlFile,storageRoot:storage,destination:snapshot,quiesced:true})).objects.length,1)
  const verification=await verifySnapshot({snapshot});assert.equal(verification.verified,true);assert.equal(verification.bytes,bytes.length);assert.equal(verification.objects,1)
  assert.equal((await readDriveBackupStatus()).status,'not_configured')
  assert.equal((await readDriveBackupStatus(root)).status,'unavailable')
  await publishVerification(snapshot)
  const monitored=await readDriveBackupStatus(root);assert.equal(monitored.status,'verified');assert.equal(monitored.bytes,bytes.length);assert.ok(!JSON.stringify(monitored).includes(root));assert.ok(!JSON.stringify(monitored).includes(verification.manifestSha256))
  const restored=path.join(root,'restored');assert.equal((await restore({snapshot,destination:restored})).verified,true)
  assert.deepEqual(await readFile(path.join(restored,'storage',id.slice(0,2),id.slice(2,4),id,'content.blob')),bytes)
  assert.equal(await readFile(path.join(restored,'metadata.sql'),'utf8'),sql)
  assert.equal((await restore({snapshot,destination:path.join(root,'single'),objectId:id})).mode,'single-object')
  await assert.rejects(restore({snapshot,destination:restored}),/EEXIST/)
  await writeFile(path.join(snapshot,'storage',id.slice(0,2),id.slice(2,4),id,'content.blob'),'corrupt')
  await assert.rejects(verifySnapshot({snapshot}),/BACKUP_HASH_MISMATCH/)
  await assert.rejects(publishVerification(snapshot),/BACKUP_HASH_MISMATCH/)
  await assert.rejects(restore({snapshot,destination:path.join(root,'corrupt-restore')}),/HASH_MISMATCH/)
  await writeFile(path.join(snapshot,'manifest.json'),'{}')
  assert.equal((await readDriveBackupStatus(root)).status,'unavailable')
 }finally{await rm(root,{recursive:true,force:true})}
})
