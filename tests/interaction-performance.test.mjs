import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sha256} from '../functions/api/_lib.js';
import {onRequestGet as activity} from '../functions/api/my-activity.js';
import * as comments from '../functions/api/comments.js';
import {onRequestPost as react} from '../functions/api/react.js';
import {onRequestGet as me} from '../functions/api/me.js';
async function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of ['0001_init.sql','0004_commissions.sql','0005_member_profiles.sql','0006_interaction_indexes.sql'])db.exec(readFileSync('migrations/'+file,'utf8'));
 const calls=[];
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},execute(){return /^\s*SELECT/i.test(sql)?{results:db.prepare(sql).all(...vals)}:(()=>{const r=db.prepare(sql).run(...vals);return {meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}})()},async first(){calls.push('first');return db.prepare(sql).get(...vals)||null},async all(){calls.push('all');return this.execute()},async run(){calls.push('run');return this.execute()}}},async batch(stmts){calls.push('batch');db.exec('BEGIN');try{const rows=stmts.map(s=>s.execute());db.exec('COMMIT');return rows}catch(e){db.exec('ROLLBACK');throw e}}};
 for(let id=1;id<=2;id++){
  db.prepare('INSERT INTO users(id,email,password_hash,name,email_verified) VALUES(?,?,?,?,1)').run(id,'person'+id+'@example.invalid','hash','测试用户'+id);
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,datetime('now','+1 day'))").run(await sha256(String(id).repeat(64)),id);
 }
 db.prepare("INSERT INTO member_profiles(user_id,avatar_key) VALUES(1,'yukino')").run();
 const request=async(handler,path,method='GET',body,user=1)=>{
  const r=await handler({env:{DB},request:new Request('https://preview.oregairu.top'+path,{method,headers:{'content-type':'application/json',origin:'https://preview.oregairu.top',...(user?{cookie:'session='+String(user).repeat(64)}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})});
  assert.match(r.headers.get('cache-control'),/no-store/);
  return {status:r.status,data:await r.json()};
 };
 return {db,calls,request};
}
test('member reads profile and identity in one D1 operation; activity uses one authenticated batch including quote and mail',async t=>{
 const {calls,request}=await fixture(t);
 const m=await request(me,'/api/me');assert.equal(m.data.user.avatarKey,'yukino');assert.deepEqual(calls,['first']);
 calls.length=0;const a=await request(activity,'/api/my-activity');assert.equal(a.data.user.id,1);assert.equal(a.status,200);assert.deepEqual(calls,['batch']);assert.deepEqual(a.data.mailSummary,{total:0,unread:0});
});
test('article loads comment, identity and reaction state in one authenticated batch; no other member data leaks',async t=>{
 const {calls,request}=await fixture(t);
 await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'测试',userId:1});
 calls.length=0;const {data}=await request(comments.onRequestGet,'/api/comments?slug=season-1','GET',undefined,2);
 assert.equal(data.user.id,2);assert.equal(data.comments[0].avatarKey,'yukino');assert.equal('email' in data.comments[0],false);assert.deepEqual(calls,['batch']);
 const guest=await request(comments.onRequestGet,'/api/comments?slug=season-1','GET',undefined,0);assert.equal(guest.data.user,null);
});
test('desired-state reactions are idempotent, use one atomic batch and reject account changes',async t=>{
 const {calls,request}=await fixture(t);
 for(const type of ['like','favorite']){
  calls.length=0;const body={slug:'season-1',type,active:true,userId:1};
  const a=await request(react,'/api/react','POST',body);assert.equal(a.data.active,true);assert.equal(a.data[type==='like'?'likes':'favorites'],1);assert.deepEqual(calls,['first','batch']);
  const b=await request(react,'/api/react','POST',body);assert.deepEqual(b,a);
  assert.equal((await request(react,'/api/react','POST',body,2)).status,409);
  const c=await request(react,'/api/react','POST',{...body,active:false});assert.equal(c.data.active,false);assert.equal(c.data[type==='like'?'likes':'favorites'],0);
 }
});
test('comment response includes committed ID and timestamp; attempts after account change do not write',async t=>{
 const {request}=await fixture(t);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'错误账号',userId:2})).status,409);
 const c=await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'有效评论',userId:1});
 assert.equal(c.status,200);assert.ok(c.data.id>0);assert.match(c.data.created_at,/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
 assert.equal((await request(comments.onRequestDelete,'/api/comments','DELETE',{id:c.data.id,userId:2})).status,409);
 assert.equal((await request(comments.onRequestDelete,'/api/comments','DELETE',{id:c.data.id,userId:1})).status,200);
});

test('fast authenticated batch never includes other members’ private activity; expired sessions return guest',async t=>{
 const {db,request,calls}=await fixture(t);
 db.prepare("INSERT INTO comments(user_id,target_type,target_id,body) VALUES(2,'post','season-1','other private activity')").run();
 db.prepare("INSERT INTO commissions(id,user_id,category,title) VALUES('00000000000000000000000000000000',2,'help','private title')").run();
 db.prepare("INSERT INTO favorites(user_id,target_type,target_id) VALUES(2,'quote','f0000')").run();
 const own=await request(activity,'/api/my-activity','GET',undefined,1);
 assert.equal(own.data.comments.length,0);assert.equal(own.data.mailSummary.total,0);assert.deepEqual(own.data.quoteFavorites,[]);
 const other=await request(activity,'/api/my-activity','GET',undefined,2);
 assert.equal(other.data.comments.length,1);assert.equal(other.data.mailSummary.total,1);assert.deepEqual(other.data.quoteFavorites,['f0000']);
 db.prepare("UPDATE sessions SET expires_at=datetime('now','-1 second') WHERE user_id=2").run();
 calls.length=0;const expired=await request(activity,'/api/my-activity','GET',undefined,2);
 assert.equal(expired.status,401);assert.equal('comments' in expired.data,false);assert.deepEqual(calls,['batch']);
 const article=await request(comments.onRequestGet,'/api/comments?slug=season-1','GET',undefined,2);
 assert.equal(article.data.user,null);assert.equal(article.data.liked,false);
});
