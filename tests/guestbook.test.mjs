import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet as get,onRequestPost as post} from '../functions/api/guestbook.js';
import {sha256} from '../functions/api/_lib.js';
const base='https://preview.oregairu.top';
async function fixture(t){
 const db=new DatabaseSync(':memory:');
 for(const migration of ['0001_init.sql','0002_auth_rate_limits.sql','0003_guestbook.sql','0008_admin_security.sql'])db.exec(readFileSync(new URL('../migrations/'+migration,import.meta.url),'utf8'));
 t.after(()=>db.close());
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return{results:db.prepare(sql).all(...vals)}},execute(){const r=db.prepare(sql).run(...vals);return{meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={DB,CODE_PEPPER:'fixture-only',ADMIN_EMAIL:'owner@example.invalid'};
 const cookies={};
 for(const [i,[key,email,name,role,verified]] of Object.entries([['alice','alice@example.invalid','Alice','admin',1],['bob','bob@example.invalid','bob@example.invalid','user',1],['owner','owner@example.invalid','站长','user',1],['unverified','unverified@example.invalid','未验证','user',0]])){
  const id=Number(i)+1;db.prepare('INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES(?,?,?,?,?,?)').run(id,email,'fixture',name,role,verified);
  const token=String(id).repeat(64);db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,datetime('now','+1 day'))").run(await sha256(token),id);cookies[key]='session='+token;
 }
 const call=async(method,user,payload,query='',status=200,origin=base)=>{
  const req=new Request(base+'/api/guestbook'+query,{method,headers:{'content-type':'application/json',origin,...(cookies[user]?{cookie:cookies[user]}:{})},...(payload===undefined?{}:{body:JSON.stringify({userId:{alice:1,bob:2,owner:3,unverified:4}[user],...payload})})});
  const r=await (method==='GET'?get:post)({env,request:req}), d=await r.json();assert.equal(r.status,status,JSON.stringify(d));assert.match(r.headers.get('cache-control'),/no-store/);return d;
 };
 return {call,db,env};
}
test('guest reading and canonical admin role, verified session required for writes, same-origin, private data never exposed',async t=>{
 const {call}=await fixture(t);
 assert.equal((await call('GET',null)).viewer,null);
 await call('POST',null,{action:'create',content:'no'},'',401);
 await call('POST','unverified',{action:'create',content:'no'},'',401);
 await call('GET','unverified',undefined,'?view=mine',401);
 await call('POST','alice',{action:'create',content:'no'},'',403,'https://evil.invalid');
 const a=await call('POST','alice',{action:'create',content:'我的公开留言 <script>alert(1)</script>'},'',201);
 const b=await call('POST','bob',{action:'create',content:'Bob note'},'',201);
 const publicResult=await call('GET',null);
 assert.equal(publicResult.entries.length,2);assert.ok(publicResult.entries.find(e=>e.id===a.id).content.includes('<script>'));
 assert.equal(publicResult.entries.find(e=>e.id===b.id).nickname,'部室成员');
 const encoded=JSON.stringify(publicResult);assert.doesNotMatch(encoded,/example\.invalid|user_id|password|email/);
 await call('GET','alice',undefined,'?view=moderation',403);
 await call('POST','alice',{action:'hide',id:b.id},'',403);
 assert.equal((await call('GET','owner',undefined,'?view=moderation')).viewer.admin,true);
 await call('GET','bob',undefined,'?summary=1',403);
});
test('one-level replies, own notes, idempotent reaction, reporting, moderation and hidden thread visibility',async t=>{
 const {call,db}=await fixture(t);
 const root=await call('POST','alice',{action:'create',content:'root'},'',201);
 const other=await call('POST','bob',{action:'create',content:'other'},'',201);
 const reply=await call('POST','bob',{action:'create',parent_id:root.id,content:'reply'},'',201);
 await call('POST','alice',{action:'create',parent_id:reply.id,content:'nested'},'',404);
 await call('POST','alice',{action:'create',parent_id:999999,content:'missing'},'',404);
 assert.equal((await call('GET',null,undefined,'?thread='+root.id)).entries[0].id,reply.id);
 assert.equal((await call('GET',null)).entries.find(e=>e.id===root.id).replies,1);
 await call('POST','bob',{action:'like',id:root.id,value:true});
 await call('POST','bob',{action:'like',id:root.id,value:true});
 assert.equal((await call('GET','bob')).entries.find(e=>e.id===root.id).likes,1);
 await call('POST','bob',{action:'like',id:root.id,value:false});
 assert.equal((await call('GET','bob')).entries.find(e=>e.id===root.id).liked,false);
 await call('POST','bob',{action:'report',id:root.id,reason:'spam'});
 await call('POST','bob',{action:'report',id:root.id,reason:'spam'},'',409);
 await call('POST','alice',{action:'report',id:root.id,reason:'spam'},'',400);
 const stats=await call('GET','owner',undefined,'?summary=1');assert.deepEqual(stats,{entries:3,reports:1,pending:1});
 const reports=await call('GET','owner',undefined,'?view=reports');assert.deepEqual(reports.entries[0].reportReasons,[{reason:'spam',count:1}]);
 await call('POST','owner',{action:'pin',id:root.id,value:true});await call('POST','owner',{action:'feature',id:root.id,value:true});
 const board=(await call('GET',null)).entries;assert.equal(board[0].id,root.id);assert.equal(board[0].featured,true);
 await call('POST','owner',{action:'hide',id:root.id});assert.equal((await call('GET',null)).entries.length,1);
 await call('GET',null,undefined,'?thread='+root.id,404);
 await call('POST','bob',{action:'create',parent_id:root.id,content:'hidden root'},'',404);
 await call('POST','bob',{action:'like',id:reply.id,value:true},'',404);
 assert.equal((await call('GET','owner',undefined,'?summary=1')).entries,1);
 assert.equal((await call('GET','alice',undefined,'?view=mine')).entries[0].status,'hidden');
 await call('POST','owner',{action:'restore',id:root.id});assert.equal((await call('GET',null,undefined,'?thread='+root.id)).entries.length,1);
 await call('POST','owner',{action:'resolve',id:root.id});assert.equal((await call('GET','owner',undefined,'?view=reports')).entries.length,0);
 await call('POST','bob',{action:'delete',id:root.id},'',404);
 await call('POST','alice',{action:'delete',id:root.id});assert.equal((await call('GET','alice',undefined,'?view=mine')).entries.length,0);
 await call('POST','owner',{action:'restore',id:root.id},'',404);
 assert.equal(db.prepare('SELECT body FROM guestbook_entries WHERE id=?').get(root.id).body,'');
 assert.equal(db.prepare("SELECT count(*) n FROM admin_security_audit WHERE event='guestbook.moderated'").get().n,5);
 assert.equal((await call('GET',null)).entries[0].id,other.id);
});
test('bounded length, invalid values, pagination and anti-flood counters',async t=>{
 const {call}=await fixture(t);
 await call('POST','alice',{action:'create',content:'x'.repeat(1201)},'',400);
 await call('POST','alice',{action:'create',content:'https://example.invalid'},'',400);
 await call('GET',null,undefined,'?page=0',400);await call('GET',null,undefined,'?page=501',400);
 for(let i=0;i<22;i++)await call('POST','alice',{action:'create',content:'Note '+i},'',201);
 await call('POST','alice',{action:'create',content:'flood'},'',429);
 const p1=await call('GET',null),p2=await call('GET',null,undefined,'?page=2');
 assert.equal(p1.entries.length,16);assert.equal(p1.hasMore,true);assert.equal(p2.entries.length,6);assert.equal(p2.hasMore,false);
 assert.equal(new Set([...p1.entries,...p2.entries].map(x=>x.id)).size,22);
});

test('stale guestbook account cannot create, like, or moderate under a different cookie',async t=>{const {call,db}=await fixture(t);const root=await call('POST','alice',{action:'create',content:'safe'},'',201);for(const payload of [{action:'create',content:'stale'},{action:'like',id:root.id,value:true},{action:'hide',id:root.id}]){const d=await call('POST','owner',{...payload,userId:1},'',409);assert.equal(d.reason,'identity_changed');}assert.equal(db.prepare('SELECT count(*) n FROM guestbook_entries').get().n,1);assert.equal(db.prepare('SELECT count(*) n FROM guestbook_likes').get().n,0);assert.equal(db.prepare('SELECT status FROM guestbook_entries').get().status,'visible');});
