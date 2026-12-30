import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sha256} from '../functions/api/_lib.js';
import {onRequestGet as activity} from '../functions/api/my-activity.js';
import * as comments from '../functions/api/comments.js';
import {onRequestPost as react} from '../functions/api/react.js';
import {onRequestGet as me} from '../functions/api/me.js';
import * as quote from '../functions/api/quote-favorites.js';
import {onRequestGet as overview} from '../functions/api/admin/overview.js';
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
  const a=await request(react,'/api/react','POST',body);assert.equal(a.data.active,true);assert.equal(a.data[type==='like'?'likes':'favorites'],1);assert.deepEqual(calls,['batch']);
  const b=await request(react,'/api/react','POST',body);assert.deepEqual(b,a);
  assert.equal((await request(react,'/api/react','POST',body,2)).status,409);
  const c=await request(react,'/api/react','POST',{...body,active:false});assert.equal(c.data.active,false);assert.equal(c.data[type==='like'?'likes':'favorites'],0);
 }
});
test('comment response includes committed ID and timestamp; attempts after account change do not write',async t=>{
 const {request,calls}=await fixture(t);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'错误账号',userId:2})).status,409);
 calls.length=0;
 const c=await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'有效评论',userId:1});
 assert.equal(c.status,200);assert.ok(c.data.id>0);assert.deepEqual(calls,['batch']);assert.match(c.data.created_at,/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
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

test('online publication checks, identity, desired reaction, and comment writes stay in one D1 batch',async t=>{
 const {db,calls,request}=await fixture(t);
 db.prepare("INSERT INTO articles(slug,title,content,status) VALUES('public-demo','Public','fixture','published')").run();
 db.prepare("INSERT INTO articles(slug,title,content,status) VALUES('private-draft','Private','fixture','draft')").run();
 const slug='article:public-demo',draft='article:private-draft';
 for(const path of [slug,draft]){
  calls.length=0;
  const body=await request(comments.onRequestGet,'/api/comments?slug='+path,'GET');
  assert.equal(body.status,path===slug?200:404);assert.deepEqual(calls,['batch']);
 }
 for(const type of ['like','favorite']){
  calls.length=0;
  const response=await request(react,'/api/react','POST',{slug,type,active:true,userId:1});
  assert.equal(response.status,200);assert.equal(response.data.active,true);assert.deepEqual(calls,['batch']);
  for(const userId of [2,'1',null,{id:1}]){
   calls.length=0;
   assert.equal((await request(react,'/api/react','POST',{slug,type,active:false,userId})).status,409);
   assert.deepEqual(calls,['batch']);
  }
  assert.equal((await request(react,'/api/react','POST',{slug:draft,type,active:true,userId:1})).status,404);
  assert.equal((await request(react,'/api/react','POST',{slug,type,active:true,userId:1},0)).status,401);
  assert.equal((await request(react,'/api/react','POST',{slug,type,active:true,userId:'1'})).status,409);
 }
 assert.equal(db.prepare("SELECT count(*) n FROM likes WHERE post_slug=?").get(slug).n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM favorites WHERE target_type='post' AND target_id=?").get(slug).n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM likes WHERE post_slug=?").get(draft).n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM favorites WHERE target_type='post' AND target_id=?").get(draft).n,0);
 calls.length=0;
 const c=await request(comments.onRequestPost,'/api/comments','POST',{slug,content:'测试线上文章',userId:1});
 assert.equal(c.status,200);assert.deepEqual(calls,['batch']);
 for(const target of [draft,'article:unknown'])assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug:target,content:'未发布',userId:1})).status,404);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug,content:'错误账号',userId:'1'})).status,409);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug,content:'外链 https://example.invalid',userId:1})).status,400);
 db.prepare("UPDATE articles SET status='draft' WHERE slug='public-demo'").run();
 for(const type of ['like','favorite'])assert.equal((await request(react,'/api/react','POST',{slug,type,active:false,userId:1})).status,404);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug,content:'下架后',userId:1})).status,404);
 assert.equal(db.prepare("SELECT count(*) n FROM comments").get().n,1);
});

test('quote favorites use one scoped batch per read/write; stale and wrong-account cookies cannot modify another member',async t=>{
 const {db,calls,request}=await fixture(t);
 const item={id:'f0000',active:true,userId:1};
 calls.length=0;
 assert.equal((await request(quote.onRequestPost,'/api/quote-favorites','POST',item)).status,200);assert.deepEqual(calls,['batch']);
 calls.length=0;const own=await request(quote.onRequestGet,'/api/quote-favorites');
 assert.deepEqual(own.data.ids,['f0000']);assert.deepEqual(calls,['batch']);
 assert.deepEqual((await request(quote.onRequestGet,'/api/quote-favorites','GET',undefined,2)).data.ids,[]);
 for(const userId of [2,'1',null,undefined])assert.equal((await request(quote.onRequestPost,'/api/quote-favorites','POST',{...item,active:false,userId})).status,409);
 assert.equal(db.prepare("SELECT count(*) n FROM favorites WHERE target_type='quote'").get().n,1);
 db.prepare("UPDATE sessions SET expires_at=datetime('now','-1 second') WHERE user_id=1").run();
 assert.equal((await request(quote.onRequestPost,'/api/quote-favorites','POST',{...item,active:false})).status,401);
 assert.equal((await request(quote.onRequestGet,'/api/quote-favorites')).status,401);
 assert.equal((await request(react,'/api/react','POST',{slug:'season-1',type:'favorite',active:true,userId:1})).status,401);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'过期',userId:1})).status,401);
 assert.equal(db.prepare("SELECT count(*) n FROM favorites").get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM comments").get().n,0);
});

test('member-only fast path is not an administrator authorization path, including MFA pending and legacy orphaned sessions',async t=>{
 const {db,request}=await fixture(t);
 db.exec(readFileSync('migrations/0008_admin_security.sql','utf8'));
 db.prepare("UPDATE users SET role='admin' WHERE id=1").run();
 db.prepare("INSERT INTO admin_mfa(user_id,version,encrypted_secret,recovery_hashes,enrolled_at) VALUES(1,'fixture','fixture','[]',1)").run();
 const ident=await request(me,'/api/me');assert.equal(ident.data.user.role,'user');assert.equal(ident.data.user.adminMfaRequired,true);
 assert.equal((await request(overview,'/api/admin/overview')).status,403);
 assert.equal((await request(react,'/api/react','POST',{slug:'season-1',type:'like',active:true,userId:1})).status,200);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'普通部员权限',userId:1})).status,200);
 assert.equal((await request(quote.onRequestPost,'/api/quote-favorites','POST',{id:'f0000',active:true,userId:1})).status,200);
 // Some historical schemas allowed orphan sessions. Do not accept one here,
 // even when a syntactically valid session token matches its row.
 db.exec('PRAGMA foreign_keys=OFF');
 db.prepare("DELETE FROM users WHERE id=2").run();
 assert.equal(db.prepare("SELECT count(*) n FROM sessions WHERE user_id=2").get().n,1);
 assert.equal((await request(react,'/api/react','POST',{slug:'season-1',type:'like',active:true,userId:2},2)).status,401);
 assert.equal((await request(comments.onRequestPost,'/api/comments','POST',{slug:'season-1',content:'孤立会话',userId:2},2)).status,401);
 assert.equal((await request(quote.onRequestPost,'/api/quote-favorites','POST',{id:'f0000',active:true,userId:2},2)).status,401);
 assert.equal(db.prepare("SELECT count(*) n FROM likes WHERE user_id=2").get().n,0);
});
