import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestPost as send} from '../functions/api/auth/request-code.js';
import {onRequestPost as verify} from '../functions/api/auth/verify.js';
import {onRequestPost as logout} from '../functions/api/auth/logout.js';
import {onRequestGet as me} from '../functions/api/me.js';
import {onRequestGet as activity} from '../functions/api/my-activity.js';
import {onRequestGet as legacyActivity} from '../functions/api/me/activity.js';
import {onRequestGet as overview} from '../functions/api/admin/overview.js';
import * as adminPosts from '../functions/api/admin/posts.js';
import * as articles from '../functions/api/articles.js';
import * as comments from '../functions/api/comments.js';
import {onRequestPost as react} from '../functions/api/react.js';
import {sha256, sameOrigin} from '../functions/api/_lib.js';
import {rateLimit} from '../functions/api/_rate.js';

const base='https://oregairu.top';
function fixture(){
 const db=new DatabaseSync(':memory:');
 for(const file of ['0001_init.sql','0002_auth_rate_limits.sql','0008_admin_security.sql','0010_article_writing.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return {results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return {meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={DB,CODE_PEPPER:'local-test-only',MAIL_FROM:'site@example.invalid',RESEND_API_KEY:'no-network',TURNSTILE_SECRET:'no-network',ADMIN_EMAIL:'owner@example.invalid'};
 return {db,env};
}
function request(path,method='GET',body,cookie,headers={}){
 return new Request(base+path,{method,headers:{'content-type':'application/json',origin:base,'cf-connecting-ip':'192.0.2.9',...(cookie?{cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
let code,sends;
const originalFetch=globalThis.fetch;
function networkMock(t){
 code=undefined;sends=0;
 globalThis.fetch=async(url,opts)=>{
  if(String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
   const value=opts.body.get('response');
   return Response.json(value==='valid'?{success:true,hostname:'oregairu.top',action:'login'}:
    value==='preview-valid'?{success:true,hostname:'preview.oregairu.top',action:'login'}:
    value==='other-valid'?{success:true,hostname:'other.invalid',action:'login'}:
    value==='expired'?{success:false,'error-codes':['timeout-or-duplicate']}:
    value==='wrong-host'?{success:true,hostname:'other.invalid',action:'login'}:
    value==='no-action'?{success:true,hostname:'oregairu.top'}:{success:false});
  }
  if(String(url)==='https://api.resend.com/emails'){sends++;code=JSON.parse(opts.body).text.match(/\d{6}/)[0];return Response.json({id:'fixture'})}
  throw Error('Unexpected network call');
 };
 t.after(()=>{globalThis.fetch=originalFetch});
}
async function call(handler,env,path,method,body,cookie,expected=200,headers){
 const r=await handler({env,request:request(path,method,body,cookie,headers)});
 const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));
 assert.match(r.headers.get('cache-control'),/no-store/);return {r,d};
}
async function login(env,email){
 await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const value=code;
 const {r,d}=await call(verify,env,'/api/auth/verify','POST',{email,code:value});
 assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
 assert.ok(d.user); return {cookie:r.headers.get('set-cookie').split(';')[0],code:value,user:d.user};
}
test('fresh migrations and fail-closed Turnstile validation',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 await call(send,{...env,TURNSTILE_SECRET:undefined},'/api/auth/request-code','POST',{email:'test@example.invalid',turnstile:'valid'},null,503);
 await call(send,env,'/api/auth/request-code','POST',{email:'test@example.invalid'},null,400);
 await call(send,env,'/api/auth/request-code','POST',{email:'test@example.invalid',turnstile:'wrong-host'},null,400);
 await call(send,env,'/api/auth/request-code','POST',{email:'test@example.invalid',turnstile:'no-action'},null,400);
 assert.equal(sends,0);
 assert.equal(db.prepare('SELECT count(*) n FROM login_codes').get().n,0);
});
test('fixed preview domain accepts only its own verified registration token; unknown aliases and expired tokens stay blocked',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 async function from(host,token,email,config=env){
  const req=new Request('https://'+host+'/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json',origin:'https://'+host,'cf-connecting-ip':'192.0.2.9'},body:JSON.stringify({email,mode:'register',turnstile:token})});
  const r=await send({request:req,env:config});return {status:r.status,body:await r.json()};
 }
 assert.equal((await from('preview.oregairu.top','valid','mismatch@example.invalid')).body.reason,'turnstile_origin_mismatch');
 assert.equal((await from('other.invalid','other-valid','other@example.invalid')).body.reason,'turnstile_host_not_allowed');
 assert.equal((await from('preview.oregairu.top','expired','expired@example.invalid')).body.reason,'turnstile_expired');
 assert.equal((await from('preview.oregairu.top','preview-valid','restricted@example.invalid',{...env,TURNSTILE_HOSTS:'oregairu.top'})).body.reason,'turnstile_host_not_allowed');
 assert.equal(sends,0);
 const good=await from('preview.oregairu.top','preview-valid','preview@example.invalid');
 assert.equal(good.status,200);assert.equal(good.body.ok,true);assert.equal(sends,1);
 assert.ok(db.prepare('SELECT email FROM login_codes WHERE email=?').get('preview@example.invalid'));
});
test('production physical OTP column order: send binds explicit columns, not positional order',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 assert.deepEqual(db.prepare('PRAGMA table_info(login_codes)').all().map(x=>x.name),['email','code_hash','expires_at','attempts','last_sent','created_at']);
 const email='order@example.invalid';await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const row=db.prepare('SELECT attempts,last_sent,created_at,expires_at FROM login_codes WHERE email=?').get(email);
 assert.equal(row.attempts,0);assert.ok(row.last_sent>0);assert.equal(row.created_at,row.last_sent);assert.equal(row.expires_at-row.last_sent,600);
 await call(verify,env,'/api/auth/verify','POST',{email,code});
});
test('OTP atomic use, canonical email, resend cooldown and logout',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const u=await login(env,'  TEST@EXAMPLE.INVALID ');
 assert.equal(u.user.email,'test@example.invalid');assert.match(u.user.nickname,/^部员-[0-9A-F]{6}$/);assert.equal(sends,1);
 await call(verify,env,'/api/auth/verify','POST',{email:'test@example.invalid',code:u.code},null,400);
 await call(send,env,'/api/auth/request-code','POST',{email:'test@example.invalid',turnstile:'valid'},null,429);
 assert.equal((await call(me,env,'/api/me','GET',undefined,u.cookie)).d.user.role,'user');
 await call(logout,env,'/api/auth/logout','POST',undefined,u.cookie,403,{origin:'https://other.invalid'});
 await call(logout,env,'/api/auth/logout','POST',undefined,u.cookie);
 assert.equal((await call(me,env,'/api/me','GET',undefined,u.cookie)).d.user,null);
});
test('twenty wrong codes prevent any further valid/invalid attempt',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='test@example.invalid';await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const correct=code,wrong=correct==='000000'?'000001':'000000';
 for(let i=0;i<20;i++)await call(verify,env,'/api/auth/verify','POST',{email,code:wrong},null,400);
 await call(verify,env,'/api/auth/verify','POST',{email,code:correct},null,400);
 assert.equal(db.prepare('SELECT attempts FROM login_codes WHERE email=?').get(email).attempts,20);
});
test('a correct code still works after nineteen incorrect attempts',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='retry@example.invalid';await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const correct=code,wrong=correct==='000000'?'000001':'000000';
 for(let i=0;i<19;i++)await call(verify,env,'/api/auth/verify','POST',{email,code:wrong},null,400);
 const {d}=await call(verify,env,'/api/auth/verify','POST',{email,code:correct});
 assert.equal(d.user.email,email);
 await call(verify,env,'/api/auth/verify','POST',{email,code:correct},null,400);
});
test('session failure rolls back account creation and code consumption, then retry succeeds',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='rollback@example.invalid';await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const correct=code;
 db.exec("CREATE TRIGGER fail_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT,'simulated failure'); END;");
 await call(verify,env,'/api/auth/verify','POST',{email,code:correct},null,503);
 assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
 assert.equal(db.prepare('SELECT attempts FROM login_codes WHERE email=?').get(email).attempts,0);
 assert.ok(db.prepare('SELECT code_hash FROM login_codes WHERE email=?').get(email).code_hash);
 db.exec('DROP TRIGGER fail_session');
 await call(verify,env,'/api/auth/verify','POST',{email,code:correct});
});
test('expired, used and incorrect codes get distinct recovery messages',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='expire@example.invalid';await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const correct=code,wrong=correct==='000000'?'000001':'000000';
 const wrongResult=await call(verify,env,'/api/auth/verify','POST',{email,code:wrong},null,400);
 assert.equal(wrongResult.d.reason,'code_mismatch');assert.equal(wrongResult.d.remaining,19);
 db.prepare('UPDATE login_codes SET expires_at=? WHERE email=?').run(Math.floor(Date.now()/1000)-1,email);
 assert.equal((await call(verify,env,'/api/auth/verify','POST',{email,code:correct},null,400)).d.reason,'code_expired');
 db.prepare('UPDATE login_codes SET expires_at=? WHERE email=?').run(Math.floor(Date.now()/1000)+600,email);
 await call(verify,env,'/api/auth/verify','POST',{email,code:correct});
 assert.equal((await call(verify,env,'/api/auth/verify','POST',{email,code:correct},null,400)).d.reason,'code_unavailable');
});
test('parallel OTP consumption admits one session',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='parallel@example.invalid';await call(send,env,'/api/auth/request-code','POST',{email,turnstile:'valid'});
 const body={email,code};
 const rs=await Promise.all(Array.from({length:4},()=>verify({env,request:request('/api/auth/verify','POST',body)})));
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,400,400,400]);
 assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,1);
});
test('atomic hashed rate counters stop at limit and reset next window',async t=>{
 const {env,db}=fixture();t.after(()=>db.close());
 assert.equal(await rateLimit(env,'test','subject',2,60,100),true);
 assert.equal(await rateLimit(env,'test','subject',2,60,100),true);
 assert.equal(await rateLimit(env,'test','subject',2,60,100),false);
 assert.equal(await rateLimit(env,'test','subject',2,60,120),true);
 assert.notEqual(db.prepare('SELECT key FROM auth_rate_limits').get().key,'subject');
});
test('origin comparison rejects missing, malformed, scheme and cross-site mismatches',()=>{
 assert.equal(sameOrigin(request('/x','POST')),true);
 for(const origin of ['https://evil.invalid','http://oregairu.top','null','%%%'])assert.equal(sameOrigin(request('/x','POST',undefined,null,{origin})),false);
 assert.equal(sameOrigin(new Request(base+'/x',{method:'POST'})),false);
 assert.equal(sameOrigin(new Request(base+'/x',{method:'POST',headers:{'sec-fetch-site':'same-origin'}})),true);
});
test('administrators: no hardcoded defaults; configured role revocation takes effect immediately',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const a=await login(env,'owner@example.invalid');
 assert.equal(a.user.role,'admin');
 const dashboard=await call(overview,env,'/api/admin/overview','GET',undefined,a.cookie);
 assert.equal(dashboard.d.recentUsers.find(u=>u.id===a.user.id).role,'admin');
 const revoked={...env,ADMIN_EMAIL:'replacement@example.invalid'};
 await call(overview,revoked,'/api/admin/overview','GET',undefined,a.cookie,403);
 assert.equal((await call(me,revoked,'/api/me','GET',undefined,a.cookie)).d.user.role,'user');
 db.prepare("UPDATE users SET role='admin' WHERE id=?").run(a.user.id);
 const noOverride={...env};delete noOverride.ADMIN_EMAIL;
 await call(overview,noOverride,'/api/admin/overview','GET',undefined,a.cookie);
 // Reading a role from the environment never mutates the database.
 assert.equal(db.prepare('SELECT role FROM users WHERE id=?').get(a.user.id).role,'admin');
});
test('editor draft/publication, authorization and profile namespace regression',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const u=await login(env,'user@example.invalid'),a=await login(env,'owner@example.invalid');
 const body={slug:'season-1',title:'Online fixture',content:'test only',status:'draft',expectedUserId:a.user.id};
 await call(adminPosts.onRequestGet,env,'/api/admin/posts','GET',undefined,u.cookie,403);
 await call(adminPosts.onRequestPost,env,'/api/admin/posts','POST',body,u.cookie,403);
 const first=(await call(adminPosts.onRequestPost,env,'/api/admin/posts','POST',body,a.cookie)).d;
 await call(articles.onRequestGet,env,'/api/articles?slug=season-1','GET',undefined,null,404);
 await call(comments.onRequestGet,env,'/api/comments?slug=article:season-1','GET',undefined,null,404);
 await call(react,env,'/api/react','POST',{slug:'article:season-1',type:'like'},u.cookie,404);
 await call(adminPosts.onRequestPost,env,'/api/admin/posts','POST',body,a.cookie,409);
 const published=(await call(adminPosts.onRequestPost,env,'/api/admin/posts','POST',{...body,originalSlug:'season-1',expectedArticleId:first.id,expectedRevision:first.revision,status:'published'},a.cookie)).d;
 assert.equal((await call(articles.onRequestGet,env,'/api/articles?slug=season-1','GET')).d.article.title,body.title);
 for(const slug of ['article:season-1','season-1']){
  await call(comments.onRequestPost,env,'/api/comments','POST',{slug,content:'test only'},u.cookie);
  await call(react,env,'/api/react','POST',{slug,type:'like'},u.cookie);
  await call(react,env,'/api/react','POST',{slug,type:'favorite'},u.cookie);
 }
 for(const endpoint of [activity,legacyActivity]){
  const {d}=await call(endpoint,env,'/api/my-activity','GET',undefined,u.cookie);
  for(const rows of [d.comments,d.likes,d.favorites]){
   assert.equal(rows.find(r=>r.slug==='article:season-1').href,'/articles/?slug=season-1');
   assert.equal(rows.find(r=>r.slug==='season-1').href,'/posts/season-1/');
   assert.equal(rows.find(r=>r.slug==='article:season-1').title,body.title);
  }
 }
 await call(adminPosts.onRequestDelete,env,'/api/admin/posts','DELETE',{slug:'season-1'},a.cookie,403,{origin:'https://evil.invalid'});
 await call(adminPosts.onRequestDelete,env,'/api/admin/posts','DELETE',{slug:'season-1'},u.cookie,403);
 await call(adminPosts.onRequestDelete,env,'/api/admin/posts','DELETE',{slug:'season-1',expectedUserId:a.user.id,expectedArticleId:published.id,expectedRevision:published.revision},a.cookie);
 const {d}=await call(activity,env,'/api/my-activity','GET',undefined,u.cookie);
 assert.equal(d.likes.find(r=>r.slug==='article:season-1').href,null);
 assert.equal(d.likes.find(r=>r.slug==='article:season-1').available,false);
 await call(comments.onRequestGet,env,'/api/comments?slug=article:season-1','GET',undefined,null,404);
 await call(react,env,'/api/react','POST',{slug:'article:season-1',type:'favorite'},u.cookie,404);
 await call(articles.onRequestGet,env,'/api/articles?slug=season-1','GET',undefined,null,404);
});
test('ordinary user cannot delete another comment; owner can delete it',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const u=await login(env,'user@example.invalid'),a=await login(env,'owner@example.invalid'),other=await login(env,'other@example.invalid');
 const {d}=await call(comments.onRequestPost,env,'/api/comments','POST',{slug:'season-1',content:'test only'},u.cookie);
 await call(comments.onRequestDelete,env,'/api/comments','DELETE',{id:d.id},other.cookie,404);
 assert.equal(db.prepare('SELECT status FROM comments WHERE id=?').get(d.id).status,'visible');
 await call(comments.onRequestDelete,env,'/api/comments','DELETE',{id:d.id},a.cookie);
 assert.equal(db.prepare('SELECT status FROM comments WHERE id=?').get(d.id).status,'deleted');
});

test('explicit login/registration forms offer bounded account-state hints without sending mail or creating an account',async t=>{
 const {db,env}=fixture(); t.after(()=>db.close()); networkMock(t);
 const email='owner@example.invalid';
 db.prepare("INSERT INTO users(email,password_hash,name,role,email_verified) VALUES (?,?,?,?,1)").run(email,'','Existing','admin');
 const path='/api/auth/request-code';
 const {d:unknown}=await call(send,env,path,'POST',{email:'unknown@example.invalid',mode:'login'},null,404);
 assert.equal(unknown.reason,'account_not_registered'); assert.ok(!('role' in unknown));assert.equal(sends,0);
 assert.equal(db.prepare('SELECT count(*) n FROM login_codes').get().n,0);
 const {d:known}=await call(send,{...env,TURNSTILE_SECRET:undefined},path,'POST',{email,mode:'login'});
 assert.deepEqual(known,{ok:true,retryAfter:30});assert.equal(sends,1);
 const duplicate=await call(send,env,path,'POST',{email,mode:'register',turnstile:'valid'},null,409);
 assert.equal(duplicate.d.reason,'account_already_registered');assert.equal(sends,1);assert.ok(!('role' in duplicate.d));
 const value=code;
 assert.deepEqual(db.prepare('SELECT attempts FROM login_codes WHERE email=?').get(email).attempts,0);
 await call(verify,env,'/api/auth/verify','POST',{email,code:value,mode:'register'},null,400);
 const {d:r}=await call(verify,env,'/api/auth/verify','POST',{email,code:value,mode:'login'});
 assert.equal(r.user.email,email);assert.equal(r.user.role,'admin');
 assert.equal(db.prepare('SELECT role FROM users WHERE email=?').get(email).role,'admin');
 assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,1);
 await call(send,env,path,'POST',{email:'new@example.invalid',mode:'register'},null,400);
 assert.equal(sends,1);
});
test('a login-only OTP cannot create a user if the original account disappears',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='gone@example.invalid';
 db.prepare("INSERT INTO users(email,password_hash,name,email_verified) VALUES (?,?,?,1)").run(email,'','Gone');
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'});
 const value=code;db.prepare('DELETE FROM users WHERE email=?').run(email);
 await call(verify,env,'/api/auth/verify','POST',{email,code:value,mode:'login'},null,409);
 await call(verify,env,'/api/auth/verify','POST',{email,code:value,mode:'register'},null,400);
 assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
});
test('existing-account email requests enforce cooldown and hourly rate limits',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='limited@example.invalid';db.prepare("INSERT INTO users(email,password_hash,name,email_verified) VALUES (?,?,?,1)").run(email,'','Limited');
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'});
 for(let i=0;i<8;i++)await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'},null,429);
 assert.equal(sends,1);
 for(let i=1;i<12;i++){db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'});}
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 const blocked=await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'},null,429);assert.match(blocked.d.error,/分钟/);
 assert.equal(sends,12);
});

test('password registration stores unique peppered hashes, password login and OTP both work',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const password='FixtureBlue8', email='pw@example.invalid';
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password:'short'},null,400);
 const {d}=await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password});
 const hash=db.prepare('SELECT password_hash FROM users WHERE id=?').get(d.user.id).password_hash;
 assert.match(hash,/^pbkdf2-sha256-peppered-v1\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
 assert.ok(!hash.includes(password));
 const {r,d:logged}=await call(passwordLogin,env,'/api/auth/password','POST',{email:' PW@EXAMPLE.INVALID ',password});
 assert.deepEqual(logged.user,d.user);assert.ok(!('password_hash' in logged.user));
 const session=r.headers.get('set-cookie').split(';')[0];
 assert.equal((await call(me,env,'/api/me','GET',undefined,session)).d.user.id,d.user.id);
 const {d:bad}=await call(passwordLogin,env,'/api/auth/password','POST',{email,password:'wrong password long enough'},null,401);
 const {d:unknown}=await call(passwordLogin,env,'/api/auth/password','POST',{email:'missing@example.invalid',password},null,401);
 assert.deepEqual(bad,unknown);
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password},null,403,{origin:'https://evil.invalid'});
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'login',code});
 assert.equal(db.prepare('SELECT password_hash FROM users WHERE id=?').get(d.user.id).password_hash,hash);
 const {hashPassword}=await import('../functions/api/auth/_password.js');
 assert.notEqual(await hashPassword(password,env.CODE_PEPPER),hash);
});

test('old account sets and resets password through purpose-bound OTP, preserving role and revoking older sessions',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const email='owner@example.invalid',password='First-Sakura8',next='Next-Sakura99';
 const old=await login(env,email);
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password},null,401);
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 const resetCode=code;
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'login',code:resetCode},null,400);
 const {r,d}=await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code:resetCode,password});
 assert.equal(d.user.id,old.user.id);assert.equal(d.user.role,'admin');
 assert.equal((await call(me,env,'/api/me','GET',undefined,old.cookie)).d.user,null);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code:resetCode,password:next},null,400);
 const logged=await call(passwordLogin,env,'/api/auth/password','POST',{email,password});
 const session=logged.r.headers.get('set-cookie').split(';')[0];
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:next});
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password},null,401);
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password:next});
 assert.equal((await call(me,env,'/api/me','GET',undefined,session)).d.user,null);
 assert.equal((await call(me,env,'/api/me','GET',undefined,r.headers.get('set-cookie').split(';')[0])).d.user,null);
});

test('reset cannot create users, cannot change password with login or registration code, and never accepts a reused code',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='victim@example.invalid',password='NeverSet8';
 assert.equal((await call(send,env,'/api/auth/request-code','POST',{email,mode:'password-reset'},null,404)).d.reason,'account_not_registered');
 assert.equal(sends,0);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code:'123456',password},null,400);
 const old=await login(env,email);db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code,password},null,400);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'login',code,password});
 assert.equal(db.prepare('SELECT password_hash FROM users WHERE id=?').get(old.user.id).password_hash,'');
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 assert.equal((await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'},null,409)).d.reason,'account_already_registered');
 assert.equal(db.prepare('SELECT password_hash FROM users WHERE id=?').get(old.user.id).password_hash,'');
 const fresh='register-purpose@example.invalid';
 await call(send,env,'/api/auth/request-code','POST',{email:fresh,mode:'register',turnstile:'valid'});
 await call(verify,env,'/api/auth/verify','POST',{email:fresh,mode:'password-reset',code,password},null,400);
 assert.equal(db.prepare('SELECT count(*) n FROM users WHERE email=?').get(fresh).n,0);
});

test('parallel password reset admits only one new session and one password',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='parallelreset@example.invalid';await login(env,email);
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 const rs=await Promise.all(['CandidateOne8','CandidateTwo8'].map(password=>verify({env,request:request('/api/auth/verify','POST',{email,mode:'password-reset',code,password})})));
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,400]);
 assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,1);
});

test('password-login cap is independent of OTP and fails closed for wrong or missing credentials',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const email='rate-pw@example.invalid',password='wrong password long enough';
 await login(env,email);
 for(let i=0;i<20;i++)await call(passwordLogin,env,'/api/auth/password','POST',{email,password},null,401);
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password},null,429);
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'login'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'login',code});
 await call(passwordLogin,{...env,CODE_PEPPER:undefined},'/api/auth/password','POST',{email,password},null,503);
});

test('ordinary passwords accept exactly 8 Unicode characters; new registration and reset enforce the requested range',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const email='ordinary-min@example.invalid',password='🌸雪春物青春🍵猫',replacement='new-password';
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 const value=code;
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:value,password:'🌸雪春物青春🍵'},null,400);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:value,password:'LongerThan15!123'},null,400);
 assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
 const created=await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:value,password});
 assert.equal(created.d.user.role,'user');
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password});
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:'snow123'},null,400);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:replacement});
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password},null,401);
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password:replacement});
});

test('configured admin registration and reset require 10 characters only after live OTP, without leaking an address',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const email='owner@example.invalid',ordinary='private@example.invalid',short='BlueSnow8',long='BlueSnow88';
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 const adminCode=code,adminWrong=code==='000000'?'000001':'000000';
 const adminError=(await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:adminWrong,password:short},null,400)).d;
 await call(send,env,'/api/auth/request-code','POST',{email:ordinary,mode:'register',turnstile:'valid'});
 const ordinaryWrong=code==='000000'?'000001':'000000';
 const ordinaryError=(await call(verify,env,'/api/auth/verify','POST',{email:ordinary,mode:'register',code:ordinaryWrong,password:short},null,400)).d;
 assert.deepEqual(adminError,ordinaryError);
 const rejected=await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:adminCode,password:short},null,400);
 assert.match(rejected.d.error,/8–15.*10–15/);assert.ok(!JSON.stringify(rejected.d).includes(email));
 assert.equal(db.prepare('SELECT attempts FROM login_codes WHERE email=?').get(email).attempts,1);
 assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
 assert.equal((await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:adminCode,password:long})).d.user.role,'admin');
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password:long});
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:short},null,400);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:'SpringMoon88'});
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password:'SpringMoon88'});
});

test('subsequently configured administrators cannot create sessions using a short ordinary password; OTP recovery stays available',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const email='promoted@example.invalid',password='SnowMoon8';
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password});
 assert.equal((await call(passwordLogin,env,'/api/auth/password','POST',{email,password})).d.user.role,'user');
 const count=db.prepare('SELECT count(*) n FROM sessions').get().n;
 const promoted={...env,ADMIN_EMAIL:email};
 const denied=(await call(passwordLogin,promoted,'/api/auth/password','POST',{email,password},null,401)).d;
 const missing=(await call(passwordLogin,promoted,'/api/auth/password','POST',{email:'missing@example.invalid',password},null,401)).d;
 assert.deepEqual(denied,missing);assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,count);
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,promoted,'/api/auth/request-code','POST',{email,mode:'login'});
 assert.equal((await call(verify,promoted,'/api/auth/verify','POST',{email,mode:'login',code})).d.user.role,'admin');
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,promoted,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 await call(verify,promoted,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:'SnowMoon123'});
 assert.equal((await call(passwordLogin,promoted,'/api/auth/password','POST',{email,password:'SnowMoon123'})).d.user.role,'admin');
});

test('unconfigured admin fallback is checked transactionally, but explicitly configured revocation stays authoritative',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const email='fallback-role@example.invalid',password='BlueRain8',fallback={...env,ADMIN_EMAIL:undefined};
 await call(send,fallback,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 await call(verify,fallback,'/api/auth/verify','POST',{email,mode:'register',code,password});
 const oldHash=db.prepare('SELECT password_hash FROM users WHERE email=?').get(email).password_hash;
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 await call(send,fallback,'/api/auth/request-code','POST',{email,mode:'password-reset'});
 const promotedDuringReset={...fallback,DB:{...fallback.DB,async batch(stmts){
   db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email);
   return fallback.DB.batch(stmts);
 }}};
 await call(verify,promotedDuringReset,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:'BlueRain9'},null,400);
 assert.equal(db.prepare('SELECT password_hash FROM users WHERE email=?').get(email).password_hash,oldHash);
 assert.equal(db.prepare('SELECT attempts FROM login_codes WHERE email=?').get(email).attempts,0);
 await call(verify,fallback,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:'BlueRain9'},null,400);
 // Explicit empty ADMIN_EMAIL revokes even a database admin role.
 const revoked={...fallback,ADMIN_EMAIL:''};
 assert.equal((await call(verify,revoked,'/api/auth/verify','POST',{email,mode:'password-reset',code,password:'BlueRain9'})).d.user.role,'user');
 assert.equal((await call(passwordLogin,revoked,'/api/auth/password','POST',{email,password:'BlueRain9'})).d.user.role,'user');
 await call(passwordLogin,fallback,'/api/auth/password','POST',{email,password:'BlueRain9'},null,401);
 // Simulate promotion between the password account read and session INSERT.
 db.prepare("UPDATE users SET role='user' WHERE email=?").run(email);
 const before=db.prepare('SELECT count(*) n FROM sessions').get().n;
 const promotedDuringLogin={...fallback,DB:{...fallback.DB,prepare(sql){
   if(sql.startsWith("INSERT INTO sessions"))db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email);
   return fallback.DB.prepare(sql);
 }}};
 await call(passwordLogin,promotedDuringLogin,'/api/auth/password','POST',{email,password:'BlueRain9'},null,401);
 assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,before);
});

test('reject fabricated static post interactions, and concurrent requests avoid uniqueness errors',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const u=await login(env,'reader@example.invalid');
 const missing='never-published-qa';
 await call(comments.onRequestGet,env,'/api/comments?slug='+missing,'GET',undefined,null,404);
 await call(comments.onRequestPost,env,'/api/comments','POST',{slug:missing,content:'fixture'},u.cookie,404);
 for(const type of ['like','favorite'])await call(react,env,'/api/react','POST',{slug:missing,type},u.cookie,404);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM comments').get().n,0);
 const slug='season-1';
 for(const [type,table] of [['like','likes'],['favorite','favorites']]){
  const req=()=>call(react,env,'/api/react','POST',{slug,type},u.cookie);
  // Both requests may observe the same initial state. The write must not throw
  // a unique constraint error, and each response describes its actual snapshot.
  await Promise.all([req(),req()]);
  assert.ok(db.prepare('SELECT COUNT(*) n FROM '+table).get().n<=1);
  const state=db.prepare('SELECT COUNT(*) n FROM '+table).get().n===1;
  assert.equal((await req()).d.active,!state);
 }
});

test('placeholder mail or signing secrets fail before verification or database writes',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 for(const variable of ['CODE_PEPPER','RESEND_API_KEY','TURNSTILE_SECRET']){
  const {d}=await call(send,{...env,[variable]:'PLACEHOLDER_REPLACE_WITH_SECRET'},'/api/auth/request-code','POST',{email:'placeholder@example.invalid',mode:'register',turnstile:'valid'},null,503);
  assert.equal(d.reason,'auth_configuration_unavailable');
 }
 assert.equal(sends,0);
 assert.equal(db.prepare('SELECT count(*) n FROM login_codes').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM auth_rate_limits').get().n,0);
});
test('definite email-provider rejection releases only its unsent OTP and preserves rate limiting',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const mock=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>String(url)==='https://api.resend.com/emails'?Response.json({error:'invalid api key'},{status:401}):mock(url,opts);
 const email='mail-failed@example.invalid';
 const {d}=await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'},null,502);
 assert.equal(d.reason,'mail_delivery_failed');
 assert.equal(db.prepare('SELECT count(*) n FROM login_codes').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM auth_rate_limits').get().n,4);
 globalThis.fetch=mock;
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code});
});
test('preview registration, password login and session cannot affect or access production DB',async t=>{
 const prod=fixture(), preview=fixture();t.after(()=>{prod.db.close();preview.db.close()});networkMock(t);
 preview.env.CODE_PEPPER='preview-different-unit-test-secret';
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const mock=globalThis.fetch;let subject='';
 globalThis.fetch=async(url,opts)=>{if(String(url)==='https://api.resend.com/emails')subject=JSON.parse(opts.body).subject;return mock(url,opts)};
 const email='isolation@example.invalid',password='Preview-Blue8';
 const fromPreview=(path,body)=>new Request('https://preview.oregairu.top'+path,{method:'POST',headers:{'content-type':'application/json',origin:'https://preview.oregairu.top','cf-connecting-ip':'192.0.2.9'},body:JSON.stringify(body)});
 const sent=await send({env:preview.env,request:fromPreview('/api/auth/request-code',{email,mode:'register',turnstile:'preview-valid'})});
 assert.equal(sent.status,200);assert.match(subject,/^【体验服】/);
 const reg=await verify({env:preview.env,request:fromPreview('/api/auth/verify',{email,mode:'register',code,password})});
 assert.equal(reg.status,200);
 const logged=await passwordLogin({env:preview.env,request:fromPreview('/api/auth/password',{email,password})});
 assert.equal(logged.status,200);
 const cookie=logged.headers.get('set-cookie').split(';')[0];
 assert.equal((await call(me,prod.env,'/api/me','GET',undefined,cookie)).d.user,null);
 await call(passwordLogin,prod.env,'/api/auth/password','POST',{email,password},null,401);
 assert.equal(prod.db.prepare('SELECT count(*) n FROM users').get().n,0);
 assert.equal(preview.db.prepare('SELECT count(*) n FROM users').get().n,1);
});

test('new passwords enforce 8–15, reject common weak values and preserve old long password login',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 const {hashPassword}=await import('../functions/api/auth/_password.js');
 const email='range@example.invalid';
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 for(const password of ['12345678','password123','AAAAAAAA','LongerThan15!123','short67'])await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password},null,400);
 await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password:'BlueSakura2026!'});
 await call(passwordLogin,env,'/api/auth/password','POST',{email,password:'BlueSakura2026!'});
 const legacy='legacy password longer than fifteen';
 db.prepare('INSERT INTO users(email,password_hash,name,email_verified) VALUES (?,?,?,1)').run('legacy@example.invalid',await hashPassword(legacy,env.CODE_PEPPER),'Legacy');
 await call(passwordLogin,env,'/api/auth/password','POST',{email:'legacy@example.invalid',password:legacy});
});
test('ordinary and administrator PC/mobile sessions coexist; logout current device leaves the other signed in',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const {onRequestPost:passwordLogin}=await import('../functions/api/auth/password.js');
 for(const [email,password,role] of [['devices@example.invalid','BlueMoon9','user'],['owner@example.invalid','SpringTea2026','admin']]){
  await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
  const reg=await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password});
  const mobile=reg.r.headers.get('set-cookie').split(';')[0];
  const pc=(await call(passwordLogin,env,'/api/auth/password','POST',{email,password})).r.headers.get('set-cookie').split(';')[0];
  assert.notEqual(mobile,pc);
  assert.equal((await call(me,env,'/api/me','GET',undefined,mobile)).d.user.role,role);
  assert.equal((await call(me,env,'/api/me','GET',undefined,pc)).d.user.role,role);
  await call(logout,env,'/api/auth/logout','POST',undefined,mobile);
  assert.equal((await call(me,env,'/api/me','GET',undefined,mobile)).d.user,null);
  assert.equal((await call(me,env,'/api/me','GET',undefined,pc)).d.user.role,role);
 }
});

test('registration emails allow 30-second resend, give exact cooldown and hourly retry details',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='frequency@example.invalid',path='/api/auth/request-code',body={email,mode:'register',turnstile:'valid'};
 const first=await call(send,env,path,'POST',body);assert.equal(first.d.retryAfter,30);
 const early=await call(send,env,path,'POST',body,null,429);
 assert.equal(early.d.reason,'send_rate_limited');assert.ok(early.d.retryAfter>0&&early.d.retryAfter<=30);
 assert.equal(Number(early.r.headers.get('retry-after')),early.d.retryAfter);
 db.prepare('UPDATE login_codes SET last_sent=? WHERE email=?').run(Math.floor(Date.now()/1000)-31,email);
 await call(send,env,path,'POST',body);assert.equal(sends,2);
 for(let i=2;i<12;i++){db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);await call(send,env,path,'POST',body);}
 db.prepare('UPDATE login_codes SET last_sent=0 WHERE email=?').run(email);
 const limited=await call(send,env,path,'POST',body,null,429);
 assert.ok(limited.d.retryAfter>0&&limited.d.retryAfter<=3600);assert.match(limited.d.error,/分钟/);
});

test('profile keeps identity and article activity available when quote favorites lookup fails',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const u=await login(env,'profile-degraded@example.invalid');
 db.exec('ALTER TABLE favorites DROP COLUMN created_at');
 const {d}=await call(activity,env,'/api/my-activity','GET',undefined,u.cookie);
 assert.equal(d.user.id,u.user.id);assert.equal(d.quoteFavoritesUnavailable,true);
 assert.deepEqual(d.quoteFavorites,[]);assert.deepEqual(d.comments,[]);
});

test('a concurrent registration safely logs into the existing mailbox-verified account without changing its password',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const email='register-race@example.invalid';
 await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'});
 db.prepare("INSERT INTO users(email,password_hash,name,email_verified) VALUES (?,?,?,1)").run(email,'preserve-hash','Existing');
 const {d}=await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code,password:'CandidateBlue12'});
 assert.equal(d.registrationOutcome,'existing');assert.equal(d.user.email,email);
 assert.equal(db.prepare('SELECT password_hash FROM users WHERE email=?').get(email).password_hash,'preserve-hash');
});
test('admin overview returns unavailable rather than fictitious zero counts when a table is missing',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const owner=await login(env,'owner@example.invalid');
 db.exec('DROP TABLE likes');
 const {d}=await call(overview,env,'/api/admin/overview','GET',undefined,owner.cookie,503);
 assert.match(d.error,/暂时无法/);assert.equal('stats' in d,false);
});

test('ambiguous mail timeout keeps the received code usable and does not claim delivery',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());networkMock(t);
 const mock=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{
  if(String(url)==='https://api.resend.com/emails'){await mock(url,opts);throw Error('timeout after provider accepted');}
  return mock(url,opts);
 };
 const email='timeout@example.invalid';
 const {d}=await call(send,env,'/api/auth/request-code','POST',{email,mode:'register',turnstile:'valid'},null,202);
 assert.equal(d.delivery,'unconfirmed');assert.equal(d.ok,true);
 const spaced=code.slice(0,3)+' '+code.slice(3);
 const fullwidth=[...spaced].map(x=>/\d/.test(x)?String.fromCharCode(x.charCodeAt(0)+0xfee0):x).join('');
 const result=await call(verify,env,'/api/auth/verify','POST',{email,mode:'register',code:fullwidth});
 assert.equal(result.d.user.email,email);
});

test('temporary Siteverify network error retries same token and same idempotency key, sends email only once',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());const seen=[];let sentMail=0;
 globalThis.fetch=async(url,opts)=>{
  if(String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
   seen.push([opts.body.get('response'),opts.body.get('idempotency_key')]);
   if(seen.length===1)throw Error('synthetic transient outage');
   return Response.json({success:true,hostname:'oregairu.top',action:'login'});
  }
  if(String(url)==='https://api.resend.com/emails'){sentMail++;return Response.json({id:'fixture'});}
  throw Error('unexpected network');
 };t.after(()=>{globalThis.fetch=originalFetch});
 await call(send,env,'/api/auth/request-code','POST',{email:'retry-ts@example.invalid',mode:'register',turnstile:'valid'});
 assert.equal(seen.length,2);assert.equal(seen[0][0],'valid');assert.match(seen[0][1],/^[0-9a-f-]{36}$/i);assert.deepEqual(seen[0],seen[1]);assert.equal(sentMail,1);assert.equal(db.prepare('SELECT count(*) n FROM login_codes').get().n,1);
});
test('Siteverify invalid challenge is never retried and temporary outage exhausts safely',async t=>{
 const {db,env}=fixture();t.after(()=>db.close());let result='invalid',verifyCalls=0,mailCalls=0;
 globalThis.fetch=async(url,opts)=>{
  if(String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){
   verifyCalls++;return result==='invalid'?Response.json({success:false,'error-codes':['invalid-input-response']}):new Response('',{status:502});
  }
  if(String(url)==='https://api.resend.com/emails'){mailCalls++;return Response.json({id:'fixture'});}
  throw Error('unexpected network');
 };t.after(()=>{globalThis.fetch=originalFetch});
 const path='/api/auth/request-code',body={email:'deny-ts@example.invalid',mode:'register',turnstile:'invalid'};
 assert.equal((await call(send,env,path,'POST',body,null,400)).d.reason,'turnstile_failed');assert.equal(verifyCalls,1);
 result='outage';assert.equal((await call(send,env,path,'POST',body,null,503)).d.reason,'turnstile_service_unavailable');assert.equal(verifyCalls,3);assert.equal(mailCalls,0);assert.equal(db.prepare('SELECT count(*) n FROM login_codes').get().n,0);
});
