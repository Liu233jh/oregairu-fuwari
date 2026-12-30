import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {sha256,currentUser} from '../functions/api/_lib.js';
import {hashPassword} from '../functions/api/auth/_password.js';
import {totp,newSecret,encodeBase32,encryptSecret,decryptSecret,newRecoveryCodes,recoveryHash} from '../functions/api/auth/_admin-security.js';
import * as security from '../functions/api/auth/security.js';
import {onRequestPost as passwordLogin} from '../functions/api/auth/password.js';
import {onRequestPost as verifyEmail} from '../functions/api/auth/verify.js';
import {onRequestGet as me} from '../functions/api/me.js';
import {onRequestGet as activity} from '../functions/api/my-activity.js';
import {onRequestGet as overview} from '../functions/api/admin/overview.js';
import * as adminPosts from '../functions/api/admin/posts.js';
import * as guestbook from '../functions/api/guestbook.js';
import * as commissions from '../functions/api/commissions.js';
import * as comments from '../functions/api/comments.js';
const base='https://preview.oregairu.top',owner='owner@example.invalid',member='member@example.invalid',password='test-pass-4321';
const key='1234567890abcdef'.repeat(4);
function fixture(t){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 t.after(()=>db.close());
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return {results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return {meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 return {db,env:{DB,CODE_PEPPER:'fixture-secret',ADMIN_EMAIL:owner,ADMIN_MFA_KEY:key}};
}
const cookieOf=r=>r.headers.get('set-cookie')?.split(';')[0];
function request(path,method,body,cookie,headers={}){
 return new Request(base+path,{method,headers:{'content-type':'application/json','origin':base,'cf-connecting-ip':'192.0.2.7','user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0',...(cookie?{cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function call(h,env,path,method,body,cookie,expected=200,headers){
 const r=await h({env,request:request(path,method,body,cookie,headers)});
 const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));assert.match(r.headers.get('cache-control'),/no-store/);return {r,d};
}
async function accounts({db,env}){
 const hash=await hashPassword(password,env.CODE_PEPPER);
 db.prepare('INSERT INTO users(email,password_hash,name,email_verified) VALUES(?,?,?,1)').run(owner,hash,'Owner');
 db.prepare('INSERT INTO users(email,password_hash,name,email_verified) VALUES(?,?,?,1)').run(member,hash,'Member');
}
async function primary(f,email=owner,method='email'){
 if(method==='password'){
  const {r,d}=await call(passwordLogin,f.env,'/api/auth/password','POST',{email,password});return {cookie:cookieOf(r),user:d.user};
 }
 const reset=method==='password-reset',purpose=reset?'password-reset':'existing-login',now=Math.floor(Date.now()/1000),code='128541';
 const hash=await sha256(JSON.stringify([purpose,email,code,f.env.CODE_PEPPER]));
 f.db.prepare('INSERT OR REPLACE INTO login_codes(email,code_hash,expires_at,attempts,last_sent,created_at) VALUES(?,?,?,0,?,?)').run(email,hash,now+600,now,now);
 const {r,d}=await call(verifyEmail,f.env,'/api/auth/verify','POST',{email,code,mode:method==='email'?'login':method,...(reset?{password}:{})});
 return {cookie:cookieOf(r),user:d.user};
}
const get=(f,cookie,expected=200)=>call(security.onRequestGet,f.env,'/api/auth/security','GET',undefined,cookie,expected);
const post=(f,cookie,body,expected=200,headers)=>call(security.onRequestPost,f.env,'/api/auth/security','POST',body,cookie,expected,headers);
const currentStep=()=>Math.floor(Date.now()/30000);
async function start(f,cookie){const {d}=await post(f,cookie,{action:'begin-enroll',password});return d;}
async function activate(f,cookie){
 const setup=await start(f,cookie),step=currentStep(),code=await totp(setup.secret,step);
 await post(f,cookie,{action:'confirm-enroll',enrollmentId:setup.enrollmentId,savedRecoveryCodes:true,code});return {...setup,step,code};
}
test('RFC6238 six-digit vector; encrypted key is bound to user and version; recovery hashes are domain-bound',async()=>{
 const s=encodeBase32(new TextEncoder().encode('12345678901234567890'));
 assert.equal(await totp(s,1),'287082');
 const generated=newSecret(),cipher=await encryptSecret(generated,key,1,'one');assert.ok(!cipher.includes(generated));
 assert.equal(await decryptSecret(cipher,key,1,'one'),generated);
 await assert.rejects(decryptSecret(cipher,key,2,'one'));await assert.rejects(decryptSecret(cipher,key,1,'two'));
 const [code]=newRecoveryCodes();assert.notEqual(await recoveryHash(code,key,1,'a'),await recoveryHash(code,key,2,'a'));
});
test('configuration-first rollout, real email/role gating, password and same-origin required, pending never locks legacy admin',async t=>{
 const f=fixture(t);await accounts(f);
 const a=await primary(f,owner,'password'),u=await primary(f,member),legacy={...f,env:{...f.env,ADMIN_MFA_KEY:undefined}};
 assert.equal(a.user.role,'admin');assert.equal((await get(legacy,a.cookie)).d.configured,false);
 await post(legacy,a.cookie,{action:'begin-enroll',password},503);
 await post(f,a.cookie,{action:'begin-enroll',password},409);
 await post(f,u.cookie,{action:'begin-enroll',password},403);
 const mail=await primary(f);
 await post(f,mail.cookie,{action:'begin-enroll',password},403,{origin:'https://oregairu.top'});
 await post(f,mail.cookie,{action:'begin-enroll',password:'bad-password-1'},400);
 const setup=await start(f,mail.cookie);
 assert.equal(setup.recoveryCodes.length,8);assert.match(setup.secret,/^[A-Z2-7]{32}$/);
 const row=f.db.prepare('SELECT * FROM admin_mfa_pending').get();
 assert.ok(!JSON.stringify(row).includes(setup.secret));for(const code of setup.recoveryCodes)assert.ok(!JSON.stringify(row).includes(code));
 assert.equal(f.db.prepare('SELECT count(*) n FROM admin_mfa').get().n,0);
 await call(overview,f.env,'/api/admin/overview','GET',undefined,a.cookie);
 await post(f,a.cookie,{action:'confirm-enroll',enrollmentId:setup.enrollmentId,savedRecoveryCodes:true,code:await totp(setup.secret,currentStep())},409);
 await post(f,mail.cookie,{action:'confirm-enroll',enrollmentId:setup.enrollmentId,savedRecoveryCodes:false,code:await totp(setup.secret,currentStep())},400);
});
test('confirmed enrollment atomically gates every old and new administrator API/session path; normal users unchanged',async t=>{
 const f=fixture(t);await accounts(f);
 const old=await primary(f,owner,'password'),enroller=await primary(f),normal=await primary(f,member);
 const setup=await start(f,enroller.cookie);
 const valid=await totp(setup.secret,currentStep()),wrong=valid==='111111'?'222222':'111111';
 await post(f,enroller.cookie,{action:'confirm-enroll',enrollmentId:setup.enrollmentId,savedRecoveryCodes:true,code:wrong},400);
 const confirm=await post(f,enroller.cookie,{action:'confirm-enroll',enrollmentId:setup.enrollmentId,savedRecoveryCodes:true,code:valid});
 assert.equal(confirm.d.ok,true);assert.equal(confirm.d.verified,true);assert.equal(confirm.d.enrolled,true);assert.equal(confirm.d.userId,enroller.user.id);
 const confirmed=(await get(f,enroller.cookie)).d,oldStatus=(await get(f,old.cookie)).d;
 assert.equal(confirmed.enrollmentVersion,setup.enrollmentId);assert.equal(confirmed.enrolled,true);assert.equal(confirmed.verified,true);assert.equal(oldStatus.enrolled,true);assert.equal(oldStatus.verified,false);
 assert.equal(f.db.prepare('SELECT count(*) n FROM admin_mfa_pending').get().n,0);
 assert.equal((await get(f,enroller.cookie)).d.recoveryRemaining,8);
 await call(overview,f.env,'/api/admin/overview','GET',undefined,enroller.cookie);
 const pending=(await call(me,f.env,'/api/me','GET',undefined,old.cookie)).d.user;
 assert.equal(pending.role,'user');assert.equal(pending.adminEligible,true);assert.equal(pending.adminMfaRequired,true);
 const newMail=await primary(f),newPassword=await primary(f,owner,'password');
 for(const c of [old.cookie,newMail.cookie,newPassword.cookie]){
  assert.equal((await call(activity,f.env,'/api/my-activity','GET',undefined,c)).d.user.role,'user');
  assert.equal((await call(comments.onRequestGet,f.env,'/api/comments?slug=season-1','GET',undefined,c)).d.user.role,'user');
  await call(overview,f.env,'/api/admin/overview','GET',undefined,c,403);
  await call(adminPosts.onRequestGet,f.env,'/api/admin/posts','GET',undefined,c,403);
  await call(adminPosts.onRequestPost,f.env,'/api/admin/posts','POST',{title:'forbidden',content:'nothing',slug:'sample',status:'draft'},c,403);
  await call(guestbook.onRequestGet,f.env,'/api/guestbook?view=moderation','GET',undefined,c,403);
  await call(commissions.onRequestGet,f.env,'/api/commissions?admin=1','GET',undefined,c,403);
  assert.equal((await get(f,c)).d.devices.length,0);await post(f,c,{action:'revoke-others'},403);
 }
 const posted=await call(comments.onRequestPost,f.env,'/api/comments','POST',{slug:'season-1',content:'fixture only'},normal.cookie);
 await call(comments.onRequestDelete,f.env,'/api/comments','DELETE',{id:posted.d.id},old.cookie,404);
 assert.equal((await call(me,f.env,'/api/me','GET',undefined,normal.cookie)).d.user.role,'user');
 await call(adminPosts.onRequestPost,f.env,'/api/admin/posts','POST',{title:'fixture',content:'nothing',slug:'sample',status:'draft',expectedUserId:enroller.user.id},enroller.cookie);
 assert.equal(f.db.prepare("SELECT count(*) n FROM admin_security_audit WHERE event='article.created'").get().n,1);
 // Secret configuration accidentally removed: enrollment remains, pending cannot escalate.
 const keyMissing={...f,env:{...f.env,ADMIN_MFA_KEY:undefined}};
 assert.equal((await call(me,keyMissing.env,'/api/me','GET',undefined,old.cookie)).d.user.role,'user');
 await post(keyMissing,old.cookie,{action:'verify',code:valid},503);
 f.db.exec('DROP TABLE auth_session_devices');
 assert.equal((await call(me,keyMissing.env,'/api/me','GET',undefined,old.cookie)).d.user.role,'user');
});
test('TOTP replay and one-time recovery race are denied; password reset retains enrolled factor',async t=>{
 const f=fixture(t);await accounts(f);const a=await primary(f),setup=await activate(f,a.cookie);
 const x=await primary(f,owner,'password'),y=await primary(f,owner,'password');
 await post(f,x.cookie,{action:'verify',code:setup.code},400);
 const next=await totp(setup.secret,setup.step+1);
 const attempts=await Promise.all([x,y].map(async session=>security.onRequestPost({env:f.env,request:request('/api/auth/security','POST',{action:'verify',code:next},session.cookie)})));
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400]);
 const z=await primary(f,owner,'password'),w=await primary(f,owner,'password');
 const recovery=setup.recoveryCodes[0],uses=await Promise.all([z,w].map(session=>security.onRequestPost({env:f.env,request:request('/api/auth/security','POST',{action:'recovery',code:recovery},session.cookie)})));
 assert.deepEqual(uses.map(r=>r.status).sort(),[200,400]);
 const reset=await primary(f,owner,'password-reset');
 assert.equal(reset.user.role,'user');assert.equal(reset.user.adminMfaRequired,true);
 assert.equal(f.db.prepare('SELECT count(*) n FROM sessions WHERE user_id=1').get().n,1);
 assert.equal(f.db.prepare('SELECT count(*) n FROM auth_session_devices').get().n,1);
 assert.equal(JSON.parse(f.db.prepare('SELECT recovery_hashes FROM admin_mfa').get().recovery_hashes).length,7);
 await call(overview,f.env,'/api/admin/overview','GET',undefined,reset.cookie,403);
 await post(f,reset.cookie,{action:'recovery',code:recovery},400);
 await post(f,reset.cookie,{action:'recovery',code:setup.recoveryCodes[1]});
 await call(overview,f.env,'/api/admin/overview','GET',undefined,reset.cookie);
});
test('recovery can safely rotate after fresh email plus password; old authorizations and old recovery codes expire',async t=>{
 const f=fixture(t);await accounts(f);const a=await primary(f),old=await activate(f,a.cookie);
 const b=await primary(f);await post(f,b.cookie,{action:'recovery',code:old.recoveryCodes[0]});
 const setup=await start(f,b.cookie);
 assert.equal(f.db.prepare('SELECT version FROM admin_mfa').get().version,old.enrollmentId);
 await post(f,b.cookie,{action:'confirm-enroll',enrollmentId:setup.enrollmentId,savedRecoveryCodes:true,code:await totp(setup.secret,currentStep())});
 assert.equal(f.db.prepare('SELECT version FROM admin_mfa').get().version,setup.enrollmentId);
 await call(overview,f.env,'/api/admin/overview','GET',undefined,a.cookie,403);
 await post(f,a.cookie,{action:'recovery',code:old.recoveryCodes[1]},400);
 await call(overview,f.env,'/api/admin/overview','GET',undefined,b.cookie);
 f.db.prepare('UPDATE auth_session_devices SET mfa_until=0 WHERE session_id=?').run(await sha256(b.cookie.split('=')[1]));
 await call(overview,f.env,'/api/admin/overview','GET',undefined,b.cookie,403);
});
test('device list is account-isolated; revoke cannot target another account or current session; cascade cleans metadata',async t=>{
 const f=fixture(t);await accounts(f);const a=await primary(f,member,'password'),b=await primary(f,member),other=await primary(f);
 const list=(await get(f,a.cookie)).d;
 assert.equal(list.devices.length,2);assert.equal(list.devices.filter(d=>d.current).length,1);
 for(const session of f.db.prepare('SELECT id FROM sessions').all())assert.ok(!JSON.stringify(list).includes(session.id));
 const foreign=(await get(f,other.cookie)).d.devices[0];
 await post(f,a.cookie,{action:'revoke-one',deviceId:foreign.id},404);
 await post(f,a.cookie,{action:'revoke-one',deviceId:list.devices.find(x=>x.current).id},404);
 await post(f,a.cookie,{action:'revoke-one',deviceId:list.devices.find(x=>!x.current).id});
 assert.equal((await call(me,f.env,'/api/me','GET',undefined,b.cookie)).d.user,null);
 assert.equal(f.db.prepare('SELECT count(*) n FROM auth_session_devices').get().n,2);
 assert.equal((await get(f,other.cookie)).d.devices.length,1);
 const c=await primary(f,member);await post(f,a.cookie,{action:'revoke-others'});
 assert.equal((await call(me,f.env,'/api/me','GET',undefined,c.cookie)).d.user,null);
 assert.equal((await get(f,a.cookie)).d.total,1);
});
test('legacy unverified role stays non-admin; valid mailbox OTP verifies instead of locking administrator',async t=>{
 const f=fixture(t);await accounts(f);f.db.prepare('UPDATE users SET email_verified=0 WHERE id=1').run();
 const hash=await sha256('a'.repeat(64));f.db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,1,datetime('now','+1 hour'))").run(hash);
 assert.equal((await currentUser(f.env,request('/api/me','GET',undefined,'session='+'a'.repeat(64)))).role,'user');
 const a=await primary(f);assert.equal(a.user.role,'admin');assert.equal(f.db.prepare('SELECT email_verified FROM users WHERE id=1').get().email_verified,1);
});
test('synthetic backup and restore preserve active factor, security metadata and constraints; never use real DB',async t=>{
 const f=fixture(t);await accounts(f);const a=await primary(f),setup=await activate(f,a.cookie);
 // A fixture-only SQL export/restore using the migration schema and table data.
 const copy=new DatabaseSync(':memory:');t.after(()=>copy.close());copy.exec('PRAGMA foreign_keys=ON');
 for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())copy.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 for(const table of ['users','sessions','auth_session_devices','admin_mfa','admin_mfa_pending','admin_security_audit']){
  const rows=f.db.prepare('SELECT * FROM '+table).all();for(const row of rows){
   const cols=Object.keys(row);
   copy.prepare('INSERT INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')').run(...Object.values(row));
  }
 }
 assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(),[]);
 const row=copy.prepare('SELECT * FROM admin_mfa').get();
 assert.equal(await decryptSecret(row.encrypted_secret,key,1,row.version),setup.secret);
 assert.equal(copy.prepare('SELECT count(*) n FROM admin_security_audit').get().n,f.db.prepare('SELECT count(*) n FROM admin_security_audit').get().n);
});

test('live legacy sessions table has no created_at; device time remains accurate or unknown',async t=>{
 const f=fixture(t);f.db.exec('ALTER TABLE sessions DROP COLUMN created_at');await accounts(f);
 const a=await primary(f,owner,'password');const first=(await get(f,a.cookie)).d;
 assert.equal(first.devices.length,1);assert.ok(first.devices[0].createdAt>0);
 f.db.prepare('DELETE FROM auth_session_devices').run();
 const legacy=(await get(f,a.cookie)).d;assert.equal(legacy.devices.length,1);
 assert.equal(legacy.devices[0].createdAt,null);assert.equal(legacy.devices[0].method,'legacy');
 assert.equal(legacy.verified,true);assert.equal(legacy.configured,true);
});
