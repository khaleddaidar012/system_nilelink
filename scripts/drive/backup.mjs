/** Offline, quiesced Drive snapshots. Never accesses a live database or changes agents. */
import {DatabaseSync} from 'node:sqlite'
import {createReadStream,createWriteStream} from 'node:fs'
import {mkdir,readFile,writeFile,lstat,realpath,rename,unlink} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {createHash,randomUUID} from 'node:crypto'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
async function directory(location){
 const absolute=path.resolve(location);let cursor=absolute
 while(true){const stat=await lstat(cursor);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('UNSAFE_DIRECTORY');const parent=path.dirname(cursor);if(parent===cursor)break;cursor=parent}
 if((await realpath(absolute)).toLowerCase()!==absolute.toLowerCase())throw Error('UNSAFE_DIRECTORY')
 return absolute
}
async function regular(location){const stat=await lstat(location);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('UNSAFE_FILE');return stat}
async function hashFile(file){await regular(file);const hash=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(file)){bytes+=chunk.length;hash.update(chunk)}return {bytes,sha256:hash.digest('hex')}}
async function emptyDestination(destination){const parent=await directory(path.dirname(path.resolve(destination)));const target=path.join(parent,path.basename(destination));await mkdir(target);return target}
function references(sql){
 const db=new DatabaseSync(':memory:')
 try{
  // Only operator-produced D1 exports are accepted. This is not an untrusted SQL importer.
  db.exec(sql)
  const references=db.prepare("SELECT data FROM drive_files WHERE state IN ('ready','trashed') UNION ALL SELECT v.data FROM drive_file_versions v JOIN drive_files f ON f.id=v.fileId WHERE v.state!='deleted' AND f.state IN ('ready','trashed')").all()
  const objects=new Map()
  for(const {data} of references){const value=JSON.parse(data),id=value.storageId;if(!uuid.test(id)||!Number.isSafeInteger(value.bytes)||value.bytes<1||!/^[a-f0-9]{64}$/.test(value.sha256))throw Error('INVALID_REFERENCE');const prior=objects.get(id);if(prior&&(prior.sha256!==value.sha256||prior.bytes!==value.bytes))throw Error('INCONSISTENT_REFERENCE');objects.set(id,{id,bytes:value.bytes,sha256:value.sha256})}
  return [...objects.values()]
 }finally{db.close()}
}
async function copyObject(sourceRoot,destinationRoot,expected){
 const relative=path.join(expected.id.slice(0,2),expected.id.slice(2,4),expected.id),source=path.join(sourceRoot,relative)
 await directory(source);const receipt=JSON.parse(await readFile(path.join(source,'receipt.json'),'utf8')),ready=JSON.parse(await readFile(path.join(source,'ready.json'),'utf8'))
 await regular(path.join(source,'receipt.json'));await regular(path.join(source,'ready.json'))
 if(receipt.sha256!==expected.sha256||receipt.bytes!==expected.bytes||ready.sha256!==expected.sha256||ready.bytes!==expected.bytes||!ready.scan?.clean||ready.scan.code!=='clean')throw Error('UNVERIFIED_OBJECT')
 const destination=path.join(destinationRoot,relative);await mkdir(destination,{recursive:true})
 for(const name of ['content.blob','receipt.json','ready.json']){await regular(path.join(source,name));await pipeline(createReadStream(path.join(source,name)),createWriteStream(path.join(destination,name),{flags:'wx'}))}
 const actual=await hashFile(path.join(destination,'content.blob'));if(actual.sha256!==expected.sha256||actual.bytes!==expected.bytes)throw Error('RESTORE_HASH_MISMATCH')
 return expected
}
/** Read-only verification: no restore destination, receipts or source files are changed. */
export async function verifySnapshot({snapshot}){
 const root=await directory(snapshot),manifestPath=path.join(root,'manifest.json')
 await regular(manifestPath)
 const manifestBytes=await readFile(manifestPath),manifest=JSON.parse(manifestBytes.toString('utf8'))
 if(manifest.format!=='nilelink-drive-backup-v1'||manifest.quiesced!==true||!Number.isFinite(Date.parse(manifest.createdAt))||!Array.isArray(manifest.objects))throw Error('INVALID_MANIFEST')
 const metadata=await hashFile(path.join(root,'metadata.sql'))
 if(metadata.sha256!==manifest.metadata?.sha256||metadata.bytes!==manifest.metadata?.bytes)throw Error('METADATA_HASH_MISMATCH')
 const objects=references(await readFile(path.join(root,'metadata.sql'),'utf8'))
 if(JSON.stringify(objects)!==JSON.stringify(manifest.objects))throw Error('MANIFEST_REFERENCE_MISMATCH')
 let bytes=0
 for(const object of objects){
  const source=path.join(root,'storage',object.id.slice(0,2),object.id.slice(2,4),object.id)
  await directory(source)
  for(const name of ['receipt.json','ready.json'])await regular(path.join(source,name))
  const receipt=JSON.parse(await readFile(path.join(source,'receipt.json'),'utf8')),ready=JSON.parse(await readFile(path.join(source,'ready.json'),'utf8'))
  if(receipt.sha256!==object.sha256||receipt.bytes!==object.bytes||ready.sha256!==object.sha256||ready.bytes!==object.bytes||ready.scan?.clean!==true||ready.scan.code!=='clean')throw Error('UNVERIFIED_OBJECT')
  const actual=await hashFile(path.join(source,'content.blob'))
  if(actual.sha256!==object.sha256||actual.bytes!==object.bytes)throw Error('BACKUP_HASH_MISMATCH')
  bytes+=actual.bytes
 }
 return {format:'nilelink-drive-verification-v1',verified:true,verifiedAt:new Date().toISOString(),snapshotCreatedAt:manifest.createdAt,objects:objects.length,bytes,metadataSha256:metadata.sha256,manifestSha256:createHash('sha256').update(manifestBytes).digest('hex')}
}
export async function publishVerification(snapshot){
 const root=await directory(snapshot),parent=await directory(path.dirname(root)),name=path.basename(root)
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(name))throw Error('INVALID_SNAPSHOT_NAME')
 const actual=await verifySnapshot({snapshot:root})
 const target=path.join(parent,'_drive-latest.json'),temporary=path.join(parent,'.drive-receipt-'+randomUUID())
 try{await regular(target)}catch(error){if(error.code!=='ENOENT')throw error}
 try{await writeFile(temporary,JSON.stringify({snapshot:name,...actual}),{flag:'wx',mode:0o600});await rename(temporary,target)}finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error})}
 return actual
}
export async function backup({sqlFile,storageRoot,destination,quiesced,publishLatest=false}){
 if(quiesced!==true)throw Error('QUIESCED_EXPORT_REQUIRED')
 await regular(sqlFile);const sql=await readFile(sqlFile,'utf8'),objects=references(sql),root=await directory(storageRoot),target=await emptyDestination(destination)
 await mkdir(path.join(target,'storage'))
 for(const object of objects)await copyObject(root,path.join(target,'storage'),object)
 await writeFile(path.join(target,'metadata.sql'),sql,{flag:'wx'})
 const metadata=await hashFile(path.join(target,'metadata.sql'))
 const manifest={format:'nilelink-drive-backup-v1',createdAt:new Date().toISOString(),quiesced:true,agentMinimum:'0.2.0',metadata,objects}
 // Manifest is written last: a partial directory is never a complete backup.
 await writeFile(path.join(target,'manifest.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
 if(publishLatest===true)await publishVerification(target)
 return manifest
}
export async function restore({snapshot,destination,objectId}){
 const root=await directory(snapshot);await regular(path.join(root,'manifest.json'))
 const manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'))
 if(manifest.format!=='nilelink-drive-backup-v1'||!Array.isArray(manifest.objects))throw Error('INVALID_MANIFEST')
 const actual=await hashFile(path.join(root,'metadata.sql'));if(actual.sha256!==manifest.metadata.sha256||actual.bytes!==manifest.metadata.bytes)throw Error('METADATA_HASH_MISMATCH')
 const expected=references(await readFile(path.join(root,'metadata.sql'),'utf8'))
 if(JSON.stringify(expected)!==JSON.stringify(manifest.objects))throw Error('MANIFEST_REFERENCE_MISMATCH')
 const objects=objectId?expected.filter(object=>object.id===objectId):expected
 if(objectId&&!objects.length)throw Error('OBJECT_NOT_IN_SNAPSHOT')
 const target=await emptyDestination(destination);await mkdir(path.join(target,'storage'))
 for(const object of objects)await copyObject(path.join(root,'storage'),path.join(target,'storage'),object)
 if(!objectId)await writeFile(path.join(target,'metadata.sql'),await readFile(path.join(root,'metadata.sql')),{flag:'wx'})
 const receipt={restoredAt:new Date().toISOString(),mode:objectId?'single-object':'full',objects:objects.length,verified:true}
 await writeFile(path.join(target,'restore-receipt.json'),JSON.stringify(receipt,null,2),{flag:'wx'});return receipt
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [command,...args]=process.argv.slice(2),options={};for(let index=0;index<args.length;index+=2){if(!args[index].startsWith('--')||!args[index+1])throw Error('INVALID_ARGUMENTS');options[args[index].slice(2)]=args[index+1]}
 const result=command==='backup'?await backup({...options,quiesced:options.quiesced==='true',publishLatest:options.publishLatest==='true'}):command==='restore'?await restore(options):command==='verify'?options.publishLatest==='true'?await publishVerification(options.snapshot):await verifySnapshot(options):(()=>{throw Error('Use backup, restore or verify')})()
 console.log(JSON.stringify(result,null,2))
}
