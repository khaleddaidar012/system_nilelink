import {z} from 'zod'
import {getD1,type D1Binding} from '../db/d1'
import {getSessionFromRequest} from '../auth/token-service'
import {getMessagingEnvironment} from '../email/config'
import {WorkflowError,type Snapshot, type Table} from '../workflows/runtime'
import type {StoredUser} from '../db/repositories/users'
import {canDrive,DRIVE_PERMISSIONS,type DrivePermission} from './permissions'
import {agentConfigured,callFileAgent,agentJSON,digest,DriveError,type FileAgentEnvironment} from './gateway'
import {DriveRepository,record,validId,validName,iso,uuid,type DriveNode} from './repository'
import {applyShareTicket,createShareLink,redeemShareLink} from './links'
import {validateFileType} from './file-policy'
import {checkRateLimit} from '../auth/rate-limiter'
import {callAgent as callBackupAgent} from '../backup/agent-client'

type Options={db?:D1Binding;session?:{userId:string;tokenType?:string}|null;env?:FileAgentEnvironment;gateway?:typeof callFileAgent}
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}})
const CHUNK=4*1024**2
async function bounded(request:Request,limit:number) {
  if(Number(request.headers.get('content-length'))>limit)throw new DriveError('PAYLOAD_TOO_LARGE',413)
  const reader=request.body?.getReader();if(!reader)return new Uint8Array(0)
  let size=0;const parts:Uint8Array[]=[]
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw new DriveError('PAYLOAD_TOO_LARGE',413);parts.push(value)}}
  finally{await reader.cancel().catch(()=>{})}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length}return bytes
}
const encode=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value))
export async function handleDrive(request:Request,options:Options={}):Promise<Response> {
  let repo:DriveRepository|undefined,action='unknown',nodeId:string|null=null
  try {
    const url=new URL(request.url),method=request.method
    if(!['GET','POST','PUT'].includes(method))return json({error:'METHOD_NOT_ALLOWED'},405)
    if(method!=='GET'&&request.headers.get('origin')!==url.origin)return json({error:'INVALID_ORIGIN'},403)
    const session=options.session===undefined?await getSessionFromRequest(request):options.session
    if(!session||session.tokenType!=='access'){
      if(checkRateLimit('drive:anonymous-audit',{windowMs:60000,maxAttempts:20}).allowed)try{const db=options.db||await getD1();const entry=record({actorId:null,actorName:'Unauthenticated',nodeId:null,action:'authentication-failed',result:'denied',requestId:uuid()});await db.prepare('INSERT INTO drive_activity_logs(id,data) VALUES(?,?)').bind(entry._id,JSON.stringify(entry)).run()}catch{}
      return json({error:'AUTHENTICATION_REQUIRED'},401)
    }
    const db=options.db||await getD1(),row=await db.prepare('SELECT data,revision FROM users WHERE id=?').bind(session.userId).first<{data:string;revision:number}>()
    if(!row)return json({error:'AUTHENTICATION_REQUIRED'},401)
    const user:StoredUser=JSON.parse(row.data)
    if(user.status!=='active')return json({error:'AUTHENTICATION_REQUIRED'},401)
    repo=new DriveRepository(db,user,{table:'users',id:user._id,revision:row.revision,data:user});repo.require('access')
    const bucket=Math.floor(Date.now()/60000),scope=method==='PUT'?'chunks':method==='GET'?'read':'write',rateId=`${user._id}:${scope}:${bucket}`
    const rate=await db.prepare('INSERT INTO drive_rate_windows(id,userId,bucket,count) VALUES(?,?,?,1) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bind(rateId,user._id,bucket).first<{count:number}>()
    if(!rate||rate.count>(scope==='chunks'?300:120))throw new DriveError('DRIVE_RATE_LIMIT',429)
    if(rate.count===1&&bucket%60===0)await db.prepare('DELETE FROM drive_rate_windows WHERE id IN (SELECT id FROM drive_rate_windows WHERE bucket<? LIMIT 500)').bind(bucket-1440).run()
    const env=options.env||getMessagingEnvironment(),gateway=options.gateway||callFileAgent
    const configuredChunk=Number((env as Record<string,string|undefined>).FILE_AGENT_CHUNK_BYTES||CHUNK)
    if(![1024**2,2*1024**2,CHUNK].includes(configuredChunk))throw new DriveError('INVALID_CHUNK_CONFIGURATION',503)
    action=url.searchParams.get('action')||'bootstrap'
    let input:Record<string,any>={}
    if(method==='POST') {
      try{input=JSON.parse(new TextDecoder().decode(await bounded(request,16384)))}catch(error){if(error instanceof DriveError)throw error;throw new DriveError('INVALID_REQUEST')}
      if(!input||typeof input!=='object'||Array.isArray(input))throw new DriveError('INVALID_REQUEST')
      action=String(input.action||'')
    }
    if(method==='GET'&&!['bootstrap','list','details','download','preview','upload-status','audit','members','shares','versions','quotas','storage','maintenance'].includes(action)||method==='POST'&&['list','details','download','preview','audit','members','versions','quotas','bootstrap','upload-status','storage','maintenance'].includes(action))throw new DriveError('METHOD_NOT_ALLOWED',405)
    const agent=async(method:string,target:string,data?:unknown)=>agentJSON(await gateway(env,method,target,data===undefined?undefined:encode(data)))
    const ticket=method==='GET'?url.searchParams.get('shareTicket'):input.shareTicket
    if(ticket)await applyShareTicket(repo,String(ticket))
    const parsed=<T>(schema:z.ZodType<T>):T=>{const value=schema.safeParse(input);if(!value.success)throw new DriveError('INVALID_REQUEST');return value.data}
    const processPurge=async(jobId:string)=>{
      const job=await repo!.read('drive_maintenance_jobs',jobId);if(!job)throw new DriveError('NOT_FOUND',404)
      if(job.data.state==='completed')return {id:jobId,state:'completed'}
      for(const storageId of job.data.storageIds){
        const object=await repo!.read('drive_objects',storageId)
        if(!object||object.data.state!=='purging')continue
        const result=await agent('DELETE',`/v2/files/${validId(storageId)}`)
        if(result.deleted!==true||result.id!==storageId)throw new DriveError('AGENT_INVALID_RESPONSE',502)
        await repo!.change({updates:[{before:object,patch:{state:'deleted'}}],inserts:[repo!.audit('object-purged',job.data.nodeId)]})
      }
      const updates=[]
      for(const fileId of job.data.fileIds){const file=await repo!.read('drive_files',fileId);if(file?.data.state==='deleted')updates.push({before:file,patch:{purgePending:false}});for(const version of await repo!.list('drive_file_versions',"fileId=? AND state!='deleted'",[fileId]))updates.push({before:version,patch:{state:'deleted'}})}
      await repo!.change({updates:[...updates,{before:job,patch:{state:'completed',completedAt:iso()}}],inserts:[repo!.audit('permanent-delete-completed',job.data.nodeId)]})
      return {id:jobId,state:'completed'}
    }
    const load=async(permission:DrivePermission,allowTrash=false)=>{
      const id=method==='GET'?url.searchParams.get('id'):input.id;nodeId=validId(id)
      const node=await repo!.node(nodeId);await repo!.authorize(node,permission);await repo!.accessibleAncestors(node,allowTrash);return node
    }
    if(action==='bootstrap') {
      const permissions=DRIVE_PERMISSIONS.filter(p=>canDrive(user,p));let status='Unavailable',health:any=null
      if(agentConfigured(env))try{const response=await gateway(env,'GET','/v1/health');health=await agentJSON(response,true);status=health.status||'Unavailable'}catch{}
      return json({permissions,configured:agentConfigured(env),status,agentVersion:health?.version??null,
        ...(canDrive(user,'view_storage')?{storage:health?.volumes??null,activeUploads:health?.activeUploads??null}:{}),chunkSize:configuredChunk})
    }
    if(action==='list') {
      repo.require('view')
      const view=url.searchParams.get('view')||'all',parentId=url.searchParams.get('parent')||null
      if(!['all','mine','shared','recent','favorites','trash'].includes(view))throw new DriveError('INVALID_VIEW')
      let parent:DriveNode|null=null
      if(parentId){parent=await repo.node(validId(parentId));if(parent.kind!=='folder')throw new DriveError('NOT_A_FOLDER');if(!await repo.allowed(parent,'view')&&!await repo.allowed(parent,'upload'))throw new DriveError('DRIVE_FORBIDDEN',403);await repo.accessibleAncestors(parent)}
      const uploadOnly=!!parent&&!await repo.allowed(parent,'view')
      const cursor=Number(url.searchParams.get('cursor')||0),sort=url.searchParams.get('sort')||'name',query=(url.searchParams.get('q')||'').trim().slice(0,180)
      if(!Number.isSafeInteger(cursor)||cursor<0||cursor>100000||!['name','bytes','date'].includes(sort))throw new DriveError('INVALID_PAGINATION')
      const order=sort==='bytes'?"coalesce(json_extract(data,'$.bytes'),0) DESC,id":sort==='date'?"json_extract(data,'$.updatedAt') DESC,id":"lower(json_extract(data,'$.name')),id"
      const condition=view==='trash'?"state='trashed'":"state NOT IN ('trashed','deleted')"
      const parentPredicate=parentId?'parentId=?':query||['recent','shared','favorites','trash'].includes(view)?'1=1':'parentId IS NULL'
      const values:any[]=[...(parentId?[parentId]:[]),query]
      const sql=`SELECT id,data,revision,kind FROM (SELECT id,data,revision,'file' AS kind FROM drive_files WHERE ${condition} AND ${parentPredicate} AND instr(lower(name),lower(?))>0 UNION ALL SELECT id,data,revision,'folder' AS kind FROM drive_folders WHERE ${condition} AND ${parentPredicate} AND instr(lower(name),lower(?))>0) ORDER BY ${order} LIMIT 201 OFFSET ?`
      const rows=await db.prepare(sql).bind(...values,...values,cursor).all<{id:string;data:string;revision:number;kind:'file'|'folder'}>()
      const favorites=await repo.list('drive_favorites','ownerId=?',[user._id]),starred=new Set(favorites.filter(f=>f.data.enabled!==false).map(f=>f.data.nodeId)),entries=[]
      for(const row of rows.results.slice(0,200)) {
        if(uploadOnly)continue
        const node:DriveNode={table:row.kind==='file'?'drive_files':'drive_folders',id:row.id,revision:row.revision,data:JSON.parse(row.data),kind:row.kind}
        if(view==='mine'&&node.data.ownerId!==user._id||view==='shared'&&node.data.ownerId===user._id||view==='favorites'&&!starred.has(node.id))continue
        if(!await repo.allowed(node,'view')&&!(node.kind==='folder'&&await repo.allowed(node,'upload')))continue
        try{await repo.accessibleAncestors(node,view==='trash')}catch(error){if(error instanceof DriveError&&error.code==='IN_TRASH')continue;throw error}
        const nodePermissions=[]
        for(const permission of ['view','upload','download','preview','rename','move','copy','share','delete','restore','manage_permissions'] as DrivePermission[])if(await repo.allowed(node,permission))nodePermissions.push(permission)
        entries.push({...repo.view(node),favorite:starred.has(node.id),permissions:nodePermissions})
      }
      const crumbs=[];let current=parent;const seen=new Set<string>()
      while(current){if(seen.has(current.id)||seen.size>64)throw new DriveError('FOLDER_CYCLE',409);seen.add(current.id);if(!await repo.allowed(current,'view')&&!await repo.allowed(current,'upload'))break;crumbs.unshift({id:current.id,name:current.data.name});current=current.data.parentId?await repo.node(current.data.parentId):null}
      return json({entries,breadcrumbs:crumbs,uploadOnly,nextCursor:!uploadOnly&&rows.results.length>200?cursor+200:null,parent:parent?repo.view(parent):null})
    }
    if(action==='details') {
      const node=await load('view',true),permissions=[]
      for(const permission of DRIVE_PERMISSIONS)if(await repo.allowed(node,permission))permissions.push(permission)
      return json({...repo.view(node),permissions})
    }
    if(action==='folder') {
      const value=parsed(z.object({action:z.literal('folder'),name:z.string(),parentId:z.string().nullable(),requestId:z.uuid()}).strict())
      const parent=await repo.parent(value.parentId,'create_folder'),name=validName(value.name),id=validId(value.requestId)
      const existing=await repo.read('drive_folders',id)
      if(existing){if(existing.data.ownerId!==user._id||existing.data.name!==name||existing.data.parentId!==(parent?.id??null))throw new DriveError('REQUEST_CONFLICT',409);return json(repo.view({...existing,kind:'folder'}))}
      const data=record({ownerId:user._id,ownerName:`${user.firstName} ${user.lastName}`,parentId:parent?.id??null,name,state:'ready'},id)
      await repo.change({inserts:[{table:'drive_folders',data},repo.audit('folder-created',id)]});return json(repo.view({table:'drive_folders',id,revision:0,data,kind:'folder'}),201)
    }
    if(action==='trash-many') {
      const value=parsed(z.object({action:z.literal('trash-many'),items:z.array(z.object({id:z.uuid(),revision:z.number().int()}).strict()).min(1).max(50)}).strict())
      if(new Set(value.items.map(i=>i.id)).size!==value.items.length)throw new DriveError('DUPLICATE_ITEMS')
      const updates=[],inserts=[]
      for(const item of value.items){const node=await repo.node(validId(item.id));await repo.authorize(node,'delete');await repo.accessibleAncestors(node);if(node.revision!==item.revision)throw new DriveError('REVISION_CONFLICT',409);if(node.kind==='file'&&node.data.state!=='ready')throw new DriveError('TRANSFER_ACTIVE',409);updates.push({before:node,patch:{previousState:node.data.state,state:'trashed',trashedAt:iso(),trashedBy:user._id}});inserts.push(repo.audit('trash',node.id))}
      await repo.change({updates,inserts});return json({success:true,count:updates.length})
    }
    if(['rename','move','trash','restore','favorite','copy'].includes(action)) {
      const permission=action==='trash'?'delete':action==='favorite'?'view':action as DrivePermission
      const node=await load(permission,action==='restore'),revision=Number(input.revision)
      if(revision!==node.revision)throw new DriveError('REVISION_CONFLICT',409)
      if(action==='favorite') {
        const id=`${user._id}:${node.id}`,existing=await repo.read('drive_favorites',id)
        await repo.change(existing?{updates:[{before:existing,patch:{enabled:existing.data.enabled===false}}]}:{inserts:[{table:'drive_favorites',data:record({ownerId:user._id,nodeId:node.id,enabled:true},id)}]})
        return json({success:true})
      }
      const patch:Record<string,unknown>={}
      if(action==='rename'){patch.name=validName(input.name);if(node.kind==='file')validateFileType(patch.name as string,node.data.mime)}
      if(action==='move') {
        const parent=await repo.parent(input.parentId,'upload');let next=parent;const seen=new Set<string>()
        while(next){if(next.id===node.id||seen.has(next.id)||seen.size>64)throw new DriveError('FOLDER_CYCLE',409);seen.add(next.id);next=next.data.parentId?await repo.node(next.data.parentId):null}
        patch.parentId=parent?.id??null
      }
      if(action==='trash'){if(node.data.state==='trashed')throw new DriveError('IN_TRASH',409);if(node.kind==='file'&&node.data.state!=='ready')throw new DriveError('TRANSFER_ACTIVE',409);patch.previousState=node.data.state;patch.state='trashed';patch.trashedAt=iso();patch.trashedBy=user._id}
      if(action==='restore'){if(node.data.state!=='trashed')throw new DriveError('NOT_IN_TRASH',409);await repo.parent(node.data.parentId,'upload');patch.state=node.data.previousState||'ready';patch.trashedAt=null}
      if(action==='copy') {
        if(node.kind==='folder') {
          const parent=await repo.parent(input.parentId,'upload'),rootId=uuid(),pending:[DriveNode,string,string][]=[[node,rootId,parent?.id??'']],visited=new Set<string>(),inserts:{table:Table;data:any}[]=[],checks:Snapshot[]=[],objects=new Map<string,Snapshot>();let bytes=0
          while(pending.length){
            const [source,id,parentId]=pending.shift()!
            if(visited.has(source.id)||visited.size>=100)throw new DriveError('COPY_TREE_LIMIT_OR_CYCLE',409)
            visited.add(source.id);await repo.authorize(source,source.kind==='file'?'download':'copy');await repo.accessibleAncestors(source);checks.push(source)
            if(source.data.state!=='ready')throw new DriveError('COPY_REQUIRES_READY_FILE',409)
            const data=record({...source.data,_id:id,ownerId:user._id,ownerName:`${user.firstName} ${user.lastName}`,parentId:parentId||null,name:source.id===node.id?validName(input.name||source.data.name):source.data.name,version:1,createdAt:iso(),updatedAt:iso()},id)
            inserts.push({table:source.kind==='file'?'drive_files':'drive_folders',data})
            if(source.kind==='file'){bytes+=source.data.bytes;objects.set(source.data.storageId,await repo.object(source.data.storageId));continue}
            for(const [table,kind]of [['drive_folders','folder'],['drive_files','file']] as const){
              const rows=await db.prepare(`SELECT id,data,revision FROM ${table} WHERE parentId=? AND state NOT IN ('trashed','deleted') LIMIT 101`).bind(source.id).all<{id:string;data:string;revision:number}>()
              if(rows.results.length>100)throw new DriveError('COPY_TREE_LIMIT_OR_CYCLE',409)
              for(const child of rows.results)pending.push([{table,kind,id:child.id,data:JSON.parse(child.data),revision:child.revision},uuid(),id])
            }
          }
          const reservation=await repo.quotaReservation(bytes)
          await repo.change({checks:[...reservation.checks,...checks,...objects.values()],extra:reservation.extra,inserts:[...inserts,repo.audit('folder-copied',rootId)]})
          return json({success:true,id:rootId,count:inserts.length})
        }
        if(node.data.state!=='ready')throw new DriveError('COPY_REQUIRES_READY_FILE',409)
        await repo.authorize(node,'download');const parent=await repo.parent(input.parentId,'upload'),id=uuid()
        const data=record({...node.data,_id:id,ownerId:user._id,ownerName:`${user.firstName} ${user.lastName}`,parentId:parent?.id??null,name:validName(input.name||node.data.name),createdAt:iso(),updatedAt:iso()},id)
        validateFileType(data.name,data.mime)
        const reservation=await repo.quotaReservation(data.bytes)
        await repo.change({...reservation,checks:[...reservation.checks,await repo.object(data.storageId)],inserts:[{table:'drive_files',data},repo.audit('file-copied',id)]});return json({success:true,id})
      }
      await repo.change({updates:[{before:node,patch}],inserts:[repo.audit(action,node.id)]});return json({success:true})
    }
    if(action==='members') {
      if(!canDrive(user,'manage_permissions')&&!canDrive(user,'share')&&!canDrive(user,'manage_storage'))throw new DriveError('DRIVE_FORBIDDEN',403)
      const rows=await db.prepare("SELECT id,json_extract(data,'$.firstName') AS firstName,json_extract(data,'$.lastName') AS lastName FROM users WHERE role IN ('staff','super_admin') AND status='active' LIMIT 200").all()
      return json({members:rows.results})
    }
    if(action==='share') {
      const value=parsed(z.object({action:z.literal('share'),id:z.uuid(),revision:z.number().int(),subjectType:z.enum(['user','department']),subjectId:z.string().min(1).max(100),rights:z.array(z.enum(['view','preview','download','upload','edit','manage'])).max(6)}).strict())
      const node=await load('share');if(node.data.ownerId!==user._id)await repo.authorize(node,'manage_permissions')
      if(node.revision!==value.revision)throw new DriveError('REVISION_CONFLICT',409)
      if(value.subjectType==='department'&&!['operations','accounts','designer'].includes(value.subjectId))throw new DriveError('INVALID_DEPARTMENT')
      if(value.subjectType==='user'){const target=await repo.read('users',value.subjectId);if(!target||target.data.status!=='active'||!['staff','super_admin'].includes(target.data.role))throw new DriveError('INVALID_RECIPIENT')}
      const id=`${node.id}:${value.subjectType}:${value.subjectId}`,existing=await repo.read('drive_permissions',id),data=record({nodeId:node.id,subjectType:value.subjectType,subjectId:value.subjectId,rights:[...new Set(value.rights)]},id)
      await repo.change({updates:existing?[{before:existing,patch:data}]:[],inserts:[...(!existing?[{table:'drive_permissions' as Table,data}]:[]),repo.audit('permissions-changed',node.id)]})
      return json({success:true})
    }
    if(action==='shares') {
      const node=await load('share');if(node.data.ownerId!==user._id)await repo.authorize(node,'manage_permissions')
      const links=await repo.list('drive_share_links','nodeId=?',[node.id])
      return json({shares:(await repo.list('drive_permissions','nodeId=?',[node.id])).map(s=>({id:s.id,subjectType:s.data.subjectType,subjectId:s.data.subjectId,rights:s.data.rights})),links:links.map(l=>({id:l.id,revoked:l.data.revoked,expiresAt:l.data.expiresAt,maxUses:l.data.maxUses,uses:l.data.uses,allowDownload:l.data.allowDownload,passwordProtected:!!l.data.passwordHash}))})
    }
    if(action==='create-link') {
      const value=parsed(z.object({action:z.literal('create-link'),id:z.uuid(),revision:z.number().int(),expiresInHours:z.number().int().min(1).max(720),maxUses:z.number().int().min(1).max(10000),allowDownload:z.boolean(),password:z.string().min(8).max(128).optional()}).strict())
      return json(await createShareLink(repo,value),201)
    }
    if(action==='open-link') {
      const value=parsed(z.object({action:z.literal('open-link'),token:z.string().length(64),password:z.string().max(128).optional()}).strict())
      return json(await redeemShareLink(repo,value.token,value.password))
    }
    if(action==='revoke-link') {
      repo.require('share');const link=await repo.read('drive_share_links',validId(input.linkId))
      if(!link)throw new DriveError('NOT_FOUND',404)
      const node=await repo.node(link.data.nodeId);await repo.authorize(node,'share');if(link.data.ownerId!==user._id)await repo.authorize(node,'manage_permissions')
      await repo.change({updates:[{before:link,patch:{revoked:true}}],inserts:[repo.audit('link-revoked',node.id)]});return json({success:true})
    }
    if(action==='upload-create') {
      const value=parsed(z.object({action:z.literal('upload-create'),requestId:z.uuid(),name:z.string(),parentId:z.string().nullable(),bytes:z.number().int().min(1).max(10*1024**3),sha256:z.string().regex(/^[a-f0-9]{64}$/),targetId:z.uuid().optional()}).strict())
      repo.require('upload')
      const target=value.targetId?await repo.node(validId(value.targetId)):null
      if(target){await repo.authorize(target,'upload');await repo.accessibleAncestors(target);if(target.kind!=='file'||target.data.state!=='ready')throw new DriveError('FILE_NOT_READY',409)}
      else await repo.parent(value.parentId,'upload')
      if(target&&value.parentId!==target.data.parentId)throw new DriveError('INVALID_PARENT')
      if(!agentConfigured(env))throw new DriveError('AGENT_NOT_CONFIGURED',503)
      const name=validName(value.name),id=validId(value.requestId)
      validateFileType(name)
      let saved=await repo.read('drive_upload_sessions',id)
      if(saved) {
        if(saved.data.ownerId!==user._id)throw new DriveError('NOT_FOUND',404)
        if(saved.data.state==='cancelled')throw new DriveError('SESSION_CLOSED',409)
        if(saved.data.bytes!==value.bytes||saved.data.sha256!==value.sha256||saved.data.name!==name||saved.data.parentId!==value.parentId||!!saved.data.replacement!==!!target||target&&saved.data.fileId!==target.id)throw new DriveError('REQUEST_CONFLICT',409)
        if(saved.data.state==='ready')return json({id,fileId:saved.data.fileId,chunkSize:saved.data.chunkSize||CHUNK,state:'ready',parts:[]},201)
      }else {
        const {checks:quotas,extra}=await repo.quotaReservation(value.bytes,target?.data.ownerId)
        const guard=uuid()
        extra.push(db.prepare("INSERT INTO _nilelink_write_guards(id,valid) SELECT ?,CASE WHEN count(*)<8 THEN 1 ELSE 0 END FROM drive_upload_sessions WHERE ownerId=? AND state NOT IN ('ready','cancelled','failed') AND json_extract(data,'$.expiresAt')>?").bind(guard,user._id,iso()),db.prepare('DELETE FROM _nilelink_write_guards WHERE id=?').bind(guard))
        const data=record({ownerId:user._id,ownerName:`${user.firstName} ${user.lastName}`,parentId:value.parentId,name,bytes:value.bytes,sha256:value.sha256,storageId:id,state:'uploading',mime:null},id)
        const upload=record({ownerId:user._id,quotaOwnerId:target?.data.ownerId||user._id,fileId:target?.id||id,storageId:id,replacement:!!target,previousStorageId:target?.data.storageId||null,name,parentId:value.parentId,bytes:value.bytes,sha256:value.sha256,chunkSize:configuredChunk,state:'pending',confirmedBytes:0,expiresAt:new Date(Date.now()+7*86400000).toISOString()},id)
        await repo.change({checks:quotas,inserts:[...(!target?[{table:'drive_files' as Table,data}]:[]),{table:'drive_upload_sessions',data:upload},repo.audit('upload-created',target?.id||id)],extra})
        saved=(await repo.read('drive_upload_sessions',id))!
      }
      const state=await agent('PUT',`/v2/uploads/${id}`,{fileId:saved.data.storageId||id,bytes:saved.data.bytes,sha256:saved.data.sha256,chunkSize:saved.data.chunkSize||CHUNK})
      return json({id,fileId:saved.data.fileId,chunkSize:saved.data.chunkSize||CHUNK,state:state.state,parts:state.parts||[]},201)
    }
    if(['upload-chunk','upload-status','upload-finalize','upload-cancel'].includes(action)) {
      repo.require('upload')
      const id=validId(method==='POST'?input.id:url.searchParams.get('id')),saved=await repo.read('drive_upload_sessions',id)
      if(!saved||saved.data.ownerId!==user._id&&user.role!=='super_admin')throw new DriveError('NOT_FOUND',404)
      const file=(await repo.node(saved.data.fileId));nodeId=file.id
      await repo.authorize(file,'upload');await repo.accessibleAncestors(file)
      if(saved.data.state==='cancelled'||file.data.state==='deleted')throw new DriveError('SESSION_CLOSED',409)
      if(action==='upload-chunk') {
        if(method!=='PUT')throw new DriveError('METHOD_NOT_ALLOWED',405)
        const index=Number(url.searchParams.get('index'))
        if(!Number.isSafeInteger(index)||index<0||index>=Math.ceil(saved.data.bytes/(saved.data.chunkSize||CHUNK)))throw new DriveError('INVALID_CHUNK')
        const bytes=await bounded(request,CHUNK),expected=Math.min(saved.data.chunkSize||CHUNK,saved.data.bytes-index*(saved.data.chunkSize||CHUNK))
        if(bytes.length!==expected||request.headers.get('x-drive-sha256')!==await digest(bytes))throw new DriveError('CHECKSUM_MISMATCH',422)
        const response=await gateway(env,'PUT',`/v2/uploads/${id}/chunks/${index}`,bytes)
        return json(await agentJSON(response))
      }
      if(action==='upload-cancel') {
        if(method!=='POST')throw new DriveError('METHOD_NOT_ALLOWED',405)
        await agent('DELETE',`/v2/uploads/${id}`)
        await repo.change({checks:[saved],updates:[{before:saved,patch:{state:'cancelled'}},...(!saved.data.replacement?[{before:file,patch:{state:'deleted'}}]:[])],inserts:[repo.audit('upload-cancelled',file.id)]})
        return json({state:'cancelled'})
      }
      if(action==='upload-finalize') {
        if(method!=='POST')throw new DriveError('METHOD_NOT_ALLOWED',405)
        await agent('POST',`/v2/uploads/${id}/finalize`)
      }else if(method!=='GET')throw new DriveError('METHOD_NOT_ALLOWED',405)
      const state=await agent('GET',`/v2/uploads/${id}`)
      if(state.fileId!==(saved.data.storageId||id)||state.sha256!==saved.data.sha256||state.bytes!==saved.data.bytes||!['uploading','verifying','quarantined','scanning','ready','failed','cancelled'].includes(state.state))throw new DriveError('RECEIPT_MISMATCH',502)
      let finalState=state.state,error=state.error||null
      if(finalState==='ready') {
        if(!state.scan?.clean||state.scan?.code!=='clean')throw new DriveError('SCAN_NOT_CONFIRMED',502)
        try{validateFileType(file.data.name,state.mime)}catch{finalState='failed';error='FILE_TYPE_MISMATCH'}
      }
      if(saved.data.state!==finalState||saved.data.confirmedBytes!==state.confirmedBytes||saved.data.error!==error) {
        const ready=finalState==='ready',inserts:{table:Table;data:any}[]=[repo.audit(ready?'upload-completed':'upload-state',file.id)],checks:Snapshot[]=[saved]
        if(ready&&saved.data.replacement){if(file.data.storageId!==saved.data.previousStorageId)throw new DriveError('VERSION_CONFLICT',409);checks.push(await repo.object(file.data.storageId));inserts.push({table:'drive_file_versions',data:record({fileId:file.id,storageId:file.data.storageId,ownerId:file.data.ownerId,bytes:file.data.bytes,sha256:file.data.sha256,mime:file.data.mime,state:'archived',version:file.data.version||1})})}
        if(ready&&!await repo.read('drive_objects',saved.data.storageId||id))inserts.push({table:'drive_objects',data:record({state:'ready',bytes:state.bytes,sha256:state.sha256,mime:state.mime,scan:state.scan},saved.data.storageId||id)})
        const patch=ready?{state:'ready',mime:state.mime,bytes:state.bytes,sha256:state.sha256,storageId:saved.data.storageId||id,version:(file.data.version||0)+1}:{state:finalState==='cancelled'?'deleted':finalState,mime:state.mime||null}
        await repo.change({checks,updates:[{before:saved,patch:{state:finalState,confirmedBytes:state.confirmedBytes,error}},...(!saved.data.replacement||ready?[{before:file,patch}]:[])],inserts})
      }
      return json({id,fileId:file.id,state:finalState,parts:state.parts||[],confirmedBytes:state.confirmedBytes,bytes:saved.data.bytes,sha256:saved.data.sha256,chunkSize:saved.data.chunkSize||CHUNK,error})
    }
    if(action==='download'||action==='preview') {
      const node=await load(action==='download'?'download':'preview')
      if(node.kind!=='file'||node.data.state!=='ready')throw new DriveError('FILE_NOT_READY',409)
      const versionId=url.searchParams.get('version'),version=versionId?await repo.read('drive_file_versions',validId(versionId)):null
      if(versionId&&(!version||version.data.fileId!==node.id||version.data.state==='deleted'))throw new DriveError('NOT_FOUND',404)
      const source=version?.data||node.data
      await repo.object(source.storageId)
      const mime=String(source.mime||'application/octet-stream'),previewable=['application/pdf','image/png','image/jpeg','image/gif','image/webp','text/plain'].includes(mime)
      if(action==='preview'&&(!previewable||source.bytes>20*1024**2))throw new DriveError('PREVIEW_NOT_AVAILABLE',415)
      const range=request.headers.get('range')
      if(range&&!/^bytes=\d*-\d*$/.test(range))throw new DriveError('INVALID_RANGE',416)
      const target=`/v2/files/${validId(source.storageId)}/content`+(range?'?range='+encodeURIComponent(range):'')
      const response=await gateway(env,'GET',target)
      if(!response.ok){await response.body?.cancel();throw new DriveError('FILE_UNAVAILABLE',response.status===416?416:503)}
      await repo.writeAudit(action,node.id)
      return new Response(response.body,{status:response.status,headers:{'content-type':action==='preview'?mime:'application/octet-stream',
        'content-disposition':`${action==='preview'?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(node.data.name)}`,
        'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",'accept-ranges':'bytes',
        ...(response.headers.get('content-range')?{'content-range':response.headers.get('content-range')!}:{}),...(response.headers.get('content-length')?{'content-length':response.headers.get('content-length')!}:{})}})
    }
    if(action==='versions') {
      const node=await load('view');if(node.kind!=='file')throw new DriveError('NOT_A_FILE')
      const versions=await repo.list('drive_file_versions',"fileId=? AND state!='deleted'",[node.id])
      return json({versions:versions.map(v=>({id:v.id,bytes:v.data.bytes,mime:v.data.mime,createdAt:v.data.createdAt,version:v.data.version})),current:node.data.version||1})
    }
    if(action==='permanent-delete') {
      const value=parsed(z.object({action:z.literal('permanent-delete'),id:z.uuid(),revision:z.number().int(),confirm:z.literal(true)}).strict())
      const root=await load('permanent_delete',true)
      if(root.data.state!=='trashed'||root.revision!==value.revision)throw new DriveError('TRASH_OR_REVISION_CONFLICT',409)
      const pending=[root],nodes:DriveNode[]=[],seen=new Set<string>(),objects=new Map<string,Snapshot>(),versions:Snapshot[]=[]
      while(pending.length){const node=pending.shift()!;if(seen.has(node.id)||seen.size>=100)throw new DriveError('PURGE_TREE_LIMIT_OR_CYCLE',409);seen.add(node.id);await repo.authorize(node,'permanent_delete');nodes.push(node)
        if(node.kind==='file'){for(const version of await repo.list('drive_file_versions',"fileId=? AND state!='deleted'",[node.id])){versions.push(version);const object=await repo.read('drive_objects',version.data.storageId);if(object)objects.set(object.id,object)}const object=await repo.read('drive_objects',node.data.storageId);if(object)objects.set(object.id,object);continue}
        for(const [table,kind]of [['drive_files','file'],['drive_folders','folder']] as const){const rows=await db.prepare(`SELECT id,data,revision FROM ${table} WHERE parentId=? AND state!='deleted' LIMIT 101`).bind(node.id).all<{id:string;data:string;revision:number}>();if(rows.results.length>100)throw new DriveError('PURGE_TREE_LIMIT_OR_CYCLE',409);for(const row of rows.results)pending.push({table,kind,id:row.id,data:JSON.parse(row.data),revision:row.revision})}
      }
      if(nodes.some(n=>n.kind==='file'&&!['ready','trashed'].includes(n.data.state)))throw new DriveError('TRANSFER_ACTIVE',409)
      const jobId=uuid(),extra=[]
      for(const object of objects.values())extra.push(db.prepare("UPDATE drive_objects SET data=json_set(data,'$.state',CASE WHEN (SELECT count(*) FROM drive_files WHERE storageId=? AND state!='deleted')+(SELECT count(*) FROM drive_file_versions v JOIN drive_files f ON f.id=v.fileId WHERE v.storageId=? AND v.state!='deleted' AND f.state!='deleted')=0 THEN 'purging' ELSE state END),revision=revision+1 WHERE id=? AND revision=?").bind(object.id,object.id,object.id,object.revision))
      await repo.change({checks:[...nodes,...versions,...objects.values()],updates:nodes.map(node=>({before:node,patch:{state:'deleted',purgePending:node.kind==='file',deletedAt:iso()}})),
        inserts:[{table:'drive_maintenance_jobs',data:record({kind:'purge',nodeId:root.id,fileIds:nodes.filter(n=>n.kind==='file').map(n=>n.id),storageIds:[...objects.keys()],state:'pending',actorId:user._id},jobId)},repo.audit('permanent-delete-requested',root.id)],extra})
      try{return json(await processPurge(jobId))}catch{return json({id:jobId,state:'pending',message:'PURGE_REQUIRES_RECONCILIATION'},202)}
    }
    if(action==='maintenance') {
      repo.require('manage_storage')
      return json({jobs:(await repo.list('drive_maintenance_jobs')).map(j=>({id:j.id,kind:j.data.kind,state:j.data.state,createdAt:j.data.createdAt,nodeId:j.data.nodeId}))})
    }
    if(action==='reconcile-purge') {
      repo.require('manage_storage');repo.require('permanent_delete')
      return json(await processPurge(validId(input.id)))
    }
    if(action==='cleanup') {
      repo.require('manage_storage')
      const value=parsed(z.object({action:z.literal('cleanup'),dryRun:z.boolean().default(true),ids:z.array(z.uuid()).max(20).optional()}).strict())
      if(value.dryRun)return json(await agent('POST','/v2/maintenance/cleanup',{dryRun:true,limit:20}))
      if(!value.ids?.length)throw new DriveError('EXPLICIT_SESSION_IDS_REQUIRED')
      const updates=[]
      for(const id of value.ids){const upload=await repo.read('drive_upload_sessions',validId(id));if(!upload)throw new DriveError('UNRECONCILED_AGENT_SESSION',409)
        if(upload.data.state!=='ready'&&upload.data.state!=='cancelled'&&Date.parse(upload.data.expiresAt)>Date.now())throw new DriveError('SESSION_NOT_EXPIRED',409)
        if(upload.data.state!=='ready'){const file=await repo.read('drive_files',upload.data.fileId);if(file&&!upload.data.replacement&&file.data.state!=='deleted')updates.push({before:file,patch:{state:'deleted'}});updates.push({before:upload,patch:{state:'cancelled'}})}
      }
      if(updates.length)await repo.change({updates,inserts:[repo.audit('session-cleanup-started',null)]})
      const result=await agent('POST','/v2/maintenance/cleanup',{dryRun:false,limit:20,ids:value.ids})
      for(const item of result.results||[])if(!value.ids.includes(item.id)||item.state!=='removed')throw new DriveError('AGENT_INVALID_RESPONSE',502)
      // A cleanup response can be lost after disk deletion. A signed 404 for the
      // exact recorded session is proof that permits idempotent reconciliation.
      for(const id of value.ids){
        const probe=await gateway(env,'GET',`/v2/uploads/${id}`)
        if(probe.status!==404){await probe.body?.cancel();continue}
        await probe.body?.cancel()
        const saved=await repo.read('drive_upload_sessions',id);if(!saved)continue
        const storageId=validId(saved.data.storageId||id),object=await repo.read('drive_objects',storageId)
        const references=await db.prepare("SELECT (SELECT count(*) FROM drive_files WHERE storageId=? AND state!='deleted')+(SELECT count(*) FROM drive_file_versions WHERE storageId=? AND state!='deleted') AS count").bind(storageId,storageId).first<{count:number}>()
        if(!object&&!references?.count){
          const removed=await agent('DELETE',`/v2/files/${storageId}`)
          if(removed.deleted!==true||removed.id!==storageId)throw new DriveError('AGENT_INVALID_RESPONSE',502)
        }
        await repo.change({checks:object?[object]:[],updates:[{before:saved,patch:{reservationReleased:true}}],inserts:[repo.audit('session-cleaned',saved.data.fileId)]})
      }
      return json(result)
    }
    if(action==='storage') {
      repo.require('view_storage')
      let metrics:any=null,health:any=null
      try{health=await agentJSON(await gateway(env,'GET','/v1/health'),true);metrics=await agent('GET','/v2/storage')
        if(health.status==='Online')await db.prepare("INSERT INTO drive_agent_state(id,data) VALUES('current',?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=revision+1").bind(JSON.stringify(record({lastSuccessfulAt:iso(),version:health.version},'current'))).run()
      }catch{}
      const last=await repo.read('drive_agent_state','current')
      const counts=await db.prepare("SELECT (SELECT count(*) FROM drive_files WHERE state!='deleted') AS files,(SELECT count(*) FROM drive_folders WHERE state!='deleted') AS folders,(SELECT count(*) FROM drive_files WHERE state='quarantined') AS quarantined,(SELECT count(*) FROM drive_upload_sessions WHERE state='failed') AS failedUploads,(SELECT count(*) FROM drive_files WHERE json_extract(data,'$.scanError') IS NOT NULL) AS scanFailures").first()
      let lastBackup:any=null
      if(!options.env)try{const value=await callBackupAgent<any>('GET','/v1/drive-backups/status',{timeoutMs:3000});if(value?.status==='verified'&&Number.isFinite(Date.parse(value.lastVerifiedAt))&&Date.parse(value.lastVerifiedAt)<=Date.now()+300000&&Number.isSafeInteger(value.objects)&&value.objects>=0&&Number.isSafeInteger(value.bytes)&&value.bytes>=0)lastBackup={status:'verified',lastVerifiedAt:value.lastVerifiedAt,snapshotCreatedAt:value.snapshotCreatedAt,objects:value.objects,bytes:value.bytes}}catch{}
      return json({status:health?.status||'Unavailable',version:health?.version||null,volumes:health?.volumes||null,activeUploads:health?.activeUploads??null,metrics,lastSuccessfulAt:last?.data.lastSuccessfulAt||null,counts,lastBackup})
    }
    if(action==='restore-version') {
      const node=await load('upload'),version=await repo.read('drive_file_versions',validId(input.versionId))
      if(node.kind!=='file'||node.data.state!=='ready'||node.revision!==Number(input.revision)||!version||version.data.fileId!==node.id||version.data.state==='deleted')throw new DriveError('VERSION_CONFLICT',409)
      const reservation=await repo.quotaReservation(version.data.bytes,node.data.ownerId)
      await repo.change({checks:[...reservation.checks,version,await repo.object(version.data.storageId),await repo.object(node.data.storageId)],extra:reservation.extra,
        updates:[{before:node,patch:{storageId:version.data.storageId,bytes:version.data.bytes,sha256:version.data.sha256,mime:version.data.mime,version:(node.data.version||1)+1}}],
        inserts:[{table:'drive_file_versions',data:record({fileId:node.id,ownerId:node.data.ownerId,bytes:node.data.bytes,sha256:node.data.sha256,mime:node.data.mime,storageId:node.data.storageId,state:'archived',version:node.data.version||1})},repo.audit('version-restored',node.id)]})
      return json({success:true})
    }
    if(action==='quotas') {
      repo.require('manage_storage')
      return json({quotas:(await repo.list('drive_quotas')).map(q=>({...q.data,id:q.id,revision:q.revision}))})
    }
    if(action==='set-quota') {
      repo.require('manage_storage')
      const value=parsed(z.object({action:z.literal('set-quota'),subjectType:z.enum(['user','department','system']),subjectId:z.string().min(1).max(100),limitBytes:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)}).strict())
      if(value.subjectType==='system'&&value.subjectId!=='all'||value.subjectType==='department'&&!['operations','accounts','designer'].includes(value.subjectId))throw new DriveError('INVALID_SUBJECT')
      if(value.subjectType==='user'){const target=await repo.read('users',value.subjectId);if(!target||!['staff','super_admin'].includes(target.data.role))throw new DriveError('INVALID_SUBJECT')}
      const id=`${value.subjectType}:${value.subjectId}`,existing=await repo.read('drive_quotas',id),data=record({subjectType:value.subjectType,subjectId:value.subjectId,limitBytes:value.limitBytes},id)
      await repo.change({updates:existing?[{before:existing,patch:data}]:[],inserts:[...(!existing?[{table:'drive_quotas' as Table,data}]:[]),repo.audit('quota-changed',null)]})
      return json({success:true})
    }
    if(action==='audit') {
      repo.require('view_audit_logs');const rows=await db.prepare('SELECT data FROM drive_activity_logs ORDER BY createdAt DESC,id DESC LIMIT 100').all<{data:string}>()
      return json({events:rows.results.map(r=>JSON.parse(r.data))})
    }
    throw new DriveError('INVALID_ACTION')
  }catch(error) {
    if(repo)await repo.writeAudit(action,nodeId,error instanceof DriveError&&error.status===403?'denied':'failed').catch(()=>{})
    if(error instanceof DriveError)return json({error:error.code},error.status)
    if(error instanceof WorkflowError)return json({error:error.status===409?'REVISION_CONFLICT':'DRIVE_FORBIDDEN'},error.status)
    return json({error:'DRIVE_UNAVAILABLE'},503)
  }
}
