import type {D1Binding} from '../db/d1'
import type {StoredUser} from '../db/repositories/users'
import {WorkflowStore, type Snapshot, type Data, type Table} from '../workflows/runtime'
import {canDrive, type DrivePermission} from './permissions'
import {DriveError} from './gateway'

export type NodeKind = 'file'|'folder'
export type DriveNode = Snapshot & {kind: NodeKind}
export const uuid = () => crypto.randomUUID()
export const iso = () => new Date().toISOString()
export function record(fields: Record<string, unknown>, id = uuid()): Data { return {_id:id,createdAt:iso(),updatedAt:iso(),...fields} }
export function validId(id: unknown): string {
  if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))throw new DriveError('INVALID_ID')
  return id
}
export function validName(input: unknown): string {
  if(typeof input!=='string')throw new DriveError('INVALID_NAME')
  const name=input.normalize('NFC').trim()
  if(!name||name.length>180||/[\x00-\x1f\x7f/\\]/.test(name)||name==='.'||name==='..')throw new DriveError('INVALID_NAME')
  return name
}
export class DriveRepository extends WorkflowStore {
  readonly requestId=uuid()
  linkGrant?:{nodeId:string;rights:string[]}
  extraChecks:Snapshot[]=[]
  private nodes=new Map<string,DriveNode|null>()
  private grants=new Map<string,Snapshot[]>()
  readonly user:StoredUser;readonly userSnapshot:Snapshot
  constructor(db:D1Binding,user:StoredUser,userSnapshot:Snapshot){super(db);this.user=user;this.userSnapshot=userSnapshot}
  require(permission:DrivePermission) { if(!canDrive(this.user,permission))throw new DriveError('DRIVE_FORBIDDEN',403) }
  async node(id:string):Promise<DriveNode> {
    validId(id)
    if(!this.nodes.has(id)) {
      const folder=await this.read('drive_folders',id), file=folder?null:await this.read('drive_files',id)
      this.nodes.set(id,folder?{...folder,kind:'folder'}:file?{...file,kind:'file'}:null)
    }
    const node=this.nodes.get(id);if(!node||node.data.state==='deleted')throw new DriveError('NOT_FOUND',404)
    return node
  }
  async allowed(node:DriveNode,permission:DrivePermission):Promise<boolean> {
    if(!canDrive(this.user,permission))return false
    if(this.user.role==='super_admin'||this.user.staffPermissions?.drive?.admin===true)return true
    if(node.data.ownerId===this.user._id)return true
    const right=permission==='copy'?'download':['view','preview','download'].includes(permission)?permission:permission==='upload'&&node.kind==='file'?'edit':['upload','create_folder'].includes(permission)?'upload':['share','manage_permissions'].includes(permission)?'manage':'edit'
    let current:DriveNode|undefined=node;const seen=new Set<string>()
    while(current) {
      if(seen.has(current.id)||seen.size>=64)throw new DriveError('FOLDER_CYCLE',409)
      seen.add(current.id)
      if(current.data.ownerId===this.user._id)return true
      if(this.linkGrant?.nodeId===current.id&&this.linkGrant.rights.includes(right))return true
      if(!this.grants.has(current.id))this.grants.set(current.id,await this.list('drive_permissions','nodeId = ?',[current.id]))
      const department=this.user.staffPermissions?.staffCategory
      if(this.grants.get(current.id)!.some(grant=>
        (grant.data.subjectType==='user'&&grant.data.subjectId===this.user._id||grant.data.subjectType==='department'&&grant.data.subjectId===department)&&
        Array.isArray(grant.data.rights)&&grant.data.rights.includes(right)))return true
      current=current.data.parentId?await this.node(current.data.parentId):undefined
    }
    return false
  }
  async authorize(node:DriveNode,permission:DrivePermission) {
    this.require(permission)
    if(!await this.allowed(node,permission))throw new DriveError('DRIVE_FORBIDDEN',403)
  }
  async accessibleAncestors(node:DriveNode,allowTrash=false) {
    let current:DriveNode|undefined=node;const seen=new Set<string>()
    while(current) {
      if(seen.has(current.id)||seen.size>=64)throw new DriveError('FOLDER_CYCLE',409)
      seen.add(current.id)
      if(!allowTrash&&current.data.state==='trashed')throw new DriveError('IN_TRASH',409)
      current=current.data.parentId?await this.node(current.data.parentId):undefined
    }
  }
  async parent(id:unknown,permission:DrivePermission):Promise<DriveNode|null> {
    if(id===null||id===undefined||id===''){this.require(permission);return null}
    const node=await this.node(validId(id));if(node.kind!=='folder')throw new DriveError('NOT_A_FOLDER')
    await this.authorize(node,permission);await this.accessibleAncestors(node);return node
  }
  audit(action:string,nodeId:string|null,result:'success'|'failed'|'denied'='success',requestId=this.requestId) {
    return {table:'drive_activity_logs' as Table,data:record({actorId:this.user._id,actorName:`${this.user.firstName} ${this.user.lastName}`,nodeId,action,result,requestId:requestId||uuid()})}
  }
  async writeAudit(action:string,nodeId:string|null,result:'success'|'failed'|'denied'='success') {
    await this.commit({inserts:[this.audit(action,nodeId,result)]})
  }
  async change(input:Parameters<WorkflowStore['commit']>[0]) {
    const snapshots=[...this.nodes.values()].filter((n):n is DriveNode=>!!n)
    await this.commit({...input,checks:[this.userSnapshot,...this.extraChecks,...snapshots,...[...this.grants.values()].flat(),...(input.checks||[])]})
    this.nodes.clear();this.grants.clear()
  }
  authorizationSnapshots():Snapshot[] {
    return [this.userSnapshot,...[...this.nodes.values()].filter((node):node is DriveNode=>!!node),...[...this.grants.values()].flat()]
  }
  async object(storageId:string) {
    const object=await this.read('drive_objects',validId(storageId));if(!object||object.data.state!=='ready')throw new DriveError('OBJECT_NOT_READY',409);return object
  }
  async quotaReservation(bytes:number,ownerId=this.user._id) {
    const quotas=await this.list('drive_quotas'),extra=[]
    const owner=ownerId===this.user._id?null:await this.read('users',ownerId),department=owner?.data.staffPermissions?.staffCategory??this.user.staffPermissions?.staffCategory
    for(const quota of quotas){const q=quota.data
      if(q.subjectType!=='system'&&!(q.subjectType==='user'&&q.subjectId===ownerId)&&!(q.subjectType==='department'&&q.subjectId===department))continue
      const predicate=q.subjectType==='system'?'1=1':q.subjectType==='user'?'ownerId=?':"ownerId IN (SELECT id FROM users WHERE json_extract(data,'$.staffPermissions.staffCategory')=?)",args=q.subjectType==='system'?[]:[q.subjectId],guard=uuid()
      const sessionPredicate=predicate.replace('ownerId',"coalesce(json_extract(data,'$.quotaOwnerId'),ownerId)")
      extra.push(this.db.prepare(`INSERT INTO _nilelink_write_guards(id,valid) SELECT ?,CASE WHEN (SELECT coalesce(sum(bytes),0) FROM drive_files WHERE ${predicate} AND (state IN ('ready','trashed') OR state='deleted' AND json_extract(data,'$.purgePending')=1))+(SELECT coalesce(sum(bytes),0) FROM drive_file_versions WHERE ${predicate} AND state!='deleted')+(SELECT coalesce(sum(bytes),0) FROM drive_upload_sessions WHERE ${sessionPredicate} AND state != 'ready' AND coalesce(json_extract(data,'$.reservationReleased'),0)=0)+ ? <= ? THEN 1 ELSE 0 END`).bind(guard,...args,...args,...args,bytes,q.limitBytes),this.db.prepare('DELETE FROM _nilelink_write_guards WHERE id=?').bind(guard))
    }
    return {checks:[...quotas,...(owner?[owner]:[])],extra}
  }
  view(node:DriveNode) {
    const d=node.data
    return {id:node.id,kind:node.kind,name:d.name,parentId:d.parentId??null,ownerId:d.ownerId,ownerName:d.ownerName,bytes:d.bytes??0,
      state:d.state,mime:d.mime||null,createdAt:d.createdAt,updatedAt:d.updatedAt,revision:node.revision,trashedAt:d.trashedAt||null}
  }
}
