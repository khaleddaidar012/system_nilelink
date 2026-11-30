import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {handleDrive} from '../../lib/drive/handler.ts'
export function fixture() {
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;')
 for(const name of readdirSync('migrations/d1').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('migrations/d1/'+name,'utf8'))
 const db={prepare(sql){return {values:[],sql,bind(...values){this.values=values;return this},async first(){return sqlite.prepare(sql).get(...this.values)||null},async all(){return {success:true,results:sqlite.prepare(sql).all(...this.values),meta:{changes:0}}},async run(){const r=sqlite.prepare(sql).run(...this.values);return {success:true,results:[],meta:{changes:Number(r.changes)}}}}},async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const s of statements){const r=sqlite.prepare(s.sql).run(...s.values);results.push({success:true,results:[],meta:{changes:Number(r.changes)}})}sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}}
 const ids={admin:'1234567890abcdef12345678',alice:'aaaaaaaaaaaaaaaaaaaaaaaa',bob:'bbbbbbbbbbbbbbbbbbbbbbbb',designer:'dddddddddddddddddddddddd'}
 const grants=Object.fromEntries(['access','view','upload','download','preview','create_folder','rename','move','copy','share','delete','restore','manage_permissions','view_storage','view_audit_logs'].map(p=>[p,true]))
 for(const [name,id] of Object.entries(ids)){const user={_id:id,email:name+'@test.invalid',firstName:name,lastName:'Test',role:name==='admin'?'super_admin':'staff',status:'active',staffPermissions:{drive:name==='designer'?undefined:grants,...(name==='designer'?{staffCategory:'designer',readOnly:true}:{staffCategory:'operations'})}};sqlite.prepare('INSERT INTO users(id,data) VALUES(?,?)').run(id,JSON.stringify(user))}
 const call=(who,method,input={})=>handleDrive(new Request('https://nilelink.test/api/admin/drive'+(method==='GET'?'?'+new URLSearchParams(input):''),{method,headers:{origin:'https://nilelink.test','content-type':'application/json'},...(method==='POST'?{body:JSON.stringify(input)}:{})}),{db,session:{userId:ids[who],tokenType:'access'},env:{}})
 return {sqlite,db,call,ids,close:()=>sqlite.close()}
}
