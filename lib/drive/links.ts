import {hashPassword,verifyPassword} from '../auth/password'
import {canDrive} from './permissions'
import {DriveError,digest} from './gateway'
import {DriveRepository,validId,record,uuid} from './repository'
import type {DriveUser} from './permissions'
import type {StoredUser} from '../db/repositories/users'
async function validIssuer(repo:DriveRepository,ownerId:string,nodeId:string) {
  const issuer=await repo.read('users',ownerId)
  if(!issuer||!canDrive(issuer.data as DriveUser,'share'))throw new DriveError('LINK_EXPIRED_OR_REVOKED',403)
  const issuerRepo=new DriveRepository(repo.db,issuer.data as StoredUser,issuer),node=await issuerRepo.node(nodeId)
  if(!await issuerRepo.allowed(node,'share'))throw new DriveError('LINK_EXPIRED_OR_REVOKED',403)
  repo.extraChecks.push(...issuerRepo.authorizationSnapshots())
  return issuer
}
export async function applyShareTicket(repo:DriveRepository,id:string) {
  const ticket=await repo.read('drive_share_tickets',validId(id))
  if(!ticket||ticket.data.userId!==repo.user._id||!Number.isFinite(Date.parse(ticket.data.expiresAt))||Date.parse(ticket.data.expiresAt)<=Date.now())throw new DriveError('LINK_EXPIRED_OR_REVOKED',403)
  const link=await repo.read('drive_share_links',ticket.data.linkId)
  if(!link||link.data.revoked||Date.parse(link.data.expiresAt)<=Date.now())throw new DriveError('LINK_EXPIRED_OR_REVOKED',403)
  const issuer=await validIssuer(repo,link.data.ownerId,link.data.nodeId)
  repo.linkGrant={nodeId:link.data.nodeId,rights:['view','preview',...(link.data.allowDownload?['download']:[])]}
  repo.extraChecks.push(ticket,link,issuer)
}
export async function createShareLink(repo:DriveRepository,input:{id:string;revision:number;expiresInHours:number;maxUses:number;allowDownload:boolean;password?:string}) {
  const node=await repo.node(validId(input.id));await repo.authorize(node,'share');await repo.accessibleAncestors(node)
  if(node.revision!==input.revision||node.kind==='file'&&node.data.state!=='ready')throw new DriveError('FILE_NOT_READY_OR_CHANGED',409)
  if(input.allowDownload)await repo.authorize(node,'download')
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
  const id=uuid(),tokenHash=await digest(new TextEncoder().encode(token)),passwordHash=input.password?await hashPassword(input.password):null
  await repo.change({inserts:[{table:'drive_share_links',data:record({nodeId:node.id,ownerId:repo.user._id,tokenHash,passwordHash,expiresAt:new Date(Date.now()+input.expiresInHours*3600000).toISOString(),maxUses:input.maxUses,uses:0,allowDownload:input.allowDownload,revoked:false,authenticatedOnly:true},id)},repo.audit('link-created',node.id)]})
  return {id,fragment:`share=${token}`,authenticatedOnly:true}
}
export async function redeemShareLink(repo:DriveRepository,token:string,password='') {
  repo.require('view')
  if(!/^[a-f0-9]{64}$/.test(token))throw new DriveError('LINK_INVALID',404)
  const failures=await repo.db.prepare("SELECT count(*) AS count FROM drive_activity_logs WHERE actorId=? AND json_extract(data,'$.action')='link-redeem-failed' AND createdAt>?").bind(repo.user._id,new Date(Date.now()-600000).toISOString()).first<{count:number}>()
  if((failures?.count||0)>=10)throw new DriveError('LINK_RATE_LIMIT',429)
  const links=await repo.list('drive_share_links','tokenHash=?',[await digest(new TextEncoder().encode(token))]),link=links[0]
  if(!link||link.data.revoked||Date.parse(link.data.expiresAt)<=Date.now()||link.data.uses>=link.data.maxUses){await repo.writeAudit('link-redeem-failed',null,'denied');throw new DriveError('LINK_INVALID',403)}
  if(link.data.passwordHash&&!await verifyPassword(password,link.data.passwordHash)){await repo.writeAudit('link-redeem-failed',link.data.nodeId,'denied');throw new DriveError('LINK_PASSWORD_REQUIRED_OR_INVALID',403)}
  const issuer=await validIssuer(repo,link.data.ownerId,link.data.nodeId)
  const node=await repo.node(link.data.nodeId);await repo.accessibleAncestors(node)
  if(node.kind==='file'&&node.data.state!=='ready')throw new DriveError('FILE_NOT_READY',409)
  const id=uuid()
  await repo.change({checks:[link,issuer],updates:[{before:link,patch:{uses:link.data.uses+1}}],inserts:[{table:'drive_share_tickets',data:record({linkId:link.id,userId:repo.user._id,expiresAt:new Date(Math.min(Date.parse(link.data.expiresAt),Date.now()+300000)).toISOString()},id)},repo.audit('link-opened',node.id)]})
  return {ticket:id,node:repo.view(node),allowDownload:link.data.allowDownload,authenticatedOnly:true}
}
