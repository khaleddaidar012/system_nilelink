import path from 'node:path'
import {lstat,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
async function plainDirectory(location:string){
 if(!path.isAbsolute(location)||location.startsWith('\\\\'))throw Error('UNSAFE_ROOT')
 let current=path.resolve(location)
 while(true){const stat=await lstat(current);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('UNSAFE_ROOT');const parent=path.dirname(current);if(parent===current)break;current=parent}
}
async function boundedFile(location:string,max:number){
 const stat=await lstat(location)
 if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>max)throw Error('UNSAFE_RECEIPT')
 const data=await readFile(location);if(data.length>max)throw Error('UNSAFE_RECEIPT');return data
}
/** Last explicit full verification, not a claim that every blob was rehashed now. */
export async function readDriveBackupStatus(root?:string){
 if(!root)return {configured:false,status:'not_configured',lastVerifiedAt:null}
 try{
  await plainDirectory(root)
  const receipt=JSON.parse((await boundedFile(path.join(root,'_drive-latest.json'),16384)).toString('utf8'))
  if(receipt.format!=='nilelink-drive-verification-v1'||receipt.verified!==true||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(receipt.snapshot)||!Number.isFinite(Date.parse(receipt.verifiedAt))||Date.parse(receipt.verifiedAt)>Date.now()+300000||!Number.isFinite(Date.parse(receipt.snapshotCreatedAt))||!Number.isSafeInteger(receipt.objects)||receipt.objects<0||!Number.isSafeInteger(receipt.bytes)||receipt.bytes<0)throw Error('INVALID_RECEIPT')
  const snapshot=path.join(root,receipt.snapshot);await plainDirectory(snapshot)
  const manifestBytes=await boundedFile(path.join(snapshot,'manifest.json'),2*1024**2)
  if(createHash('sha256').update(manifestBytes).digest('hex')!==receipt.manifestSha256)throw Error('SNAPSHOT_CHANGED')
  const manifest=JSON.parse(manifestBytes.toString('utf8'))
  if(manifest.format!=='nilelink-drive-backup-v1'||manifest.quiesced!==true||manifest.createdAt!==receipt.snapshotCreatedAt||manifest.metadata?.sha256!==receipt.metadataSha256||manifest.objects?.length!==receipt.objects)throw Error('INVALID_MANIFEST')
  return {configured:true,status:'verified',lastVerifiedAt:receipt.verifiedAt,snapshotCreatedAt:receipt.snapshotCreatedAt,objects:receipt.objects,bytes:receipt.bytes}
 }catch{return {configured:true,status:'unavailable',lastVerifiedAt:null}}
}
