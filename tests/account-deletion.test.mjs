import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestPost} from '../functions/api/me/delete-account.js';
import {sha256} from '../functions/api/_lib.js';

const base='https://preview.oregairu.top';
async function fixture(t,{legacy=false,foreignKeys=true}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of ['0001_init.sql','0002_auth_rate_limits.sql','0003_guestbook.sql','0004_commissions.sql','0005_member_profiles.sql','0006_interaction_indexes.sql','0007_account_deletion.sql','0008_admin_security.sql']){
  let sql=readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8');
  if(legacy&&file==='0001_init.sql')sql=sql.replaceAll(' REFERENCES users(id) ON DELETE CASCADE','');
  db.exec(sql);
 }
 db.exec('PRAGMA foreign_keys='+(foreignKeys?'ON':'OFF'));
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return {results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return {meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={DB,CODE_PEPPER:'local-delete-test-secret',RESEND_API_KEY:'mock-mail-only',MAIL_FROM:'no-reply@example.invalid',ADMIN_EMAIL:'admin@example.invalid'};
 const cookies={},uids={alice:1,bob:2,admin:3,former:4,unverified:5};
 for(const [name,id] of Object.entries(uids)){
  db.prepare('INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES(?,?,?,?,?,?)').run(id,name+'@example.invalid','dummy',name,name==='former'?'admin':'user',name==='unverified'?0:1);
  const token=String(id).repeat(64),sid=await sha256(token);
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").run(sid,id,'2099-01-01 00:00:00');
  cookies[name]='session='+token;
  db.prepare('INSERT INTO auth_session_devices(session_id,method,label,authenticated_at) VALUES(?,?,?,?)').run(sid,'password','test device',1);
 }
 const extraToken='a'.repeat(64);db.prepare('INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)').run(await sha256(extraToken),1,'2099-01-01 00:00:00');cookies.alice2='session='+extraToken;
 db.prepare('INSERT INTO auth_session_devices(session_id,method,label,authenticated_at) VALUES(?,?,?,?)').run(await sha256(extraToken),'email','other alice device',2);
 const previous=globalThis.fetch;
 const sent=[];let mailBehavior='ok';
 globalThis.fetch=async (url,opts)=>{
  assert.equal(url,'https://api.resend.com/emails','no real outbound call');
  const body=JSON.parse(opts.body);
  const code=body.text.match(/验证码：(\d{6})/)?.[1];assert.match(code,/^\d{6}$/);
  sent.push({...body,code});
  if(mailBehavior==='timeout')throw Error('simulated timeout');
  return Response.json({id:'fixture'},{status:mailBehavior==='reject'?400:200});
 };
 t.after(()=>{globalThis.fetch=previous});
 async function post(kind,data,expect,headers={}){
  const request=new Request(base+'/api/me/delete-account',{method:'POST',headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.44',...(cookies[kind]?{cookie:cookies[kind]}:{}),...headers},body:JSON.stringify(data)});
  const r=await onRequestPost({request,env}),d=await r.json();
  if(expect!==undefined)assert.equal(r.status,expect,JSON.stringify(d));
  assert.match(r.headers.get('cache-control'),/no-store, private/);
  return {r,d};
 }
 const requestCode=(kind='alice',expectedUserId=kind==='alice2'?1:uids[kind])=>post(kind,{action:'request',expectedUserId},200);
 const confirm=(kind='alice',code=sent.at(-1)?.code,expect=200,extra={})=>post(kind,{action:'confirm',expectedUserId:kind==='alice2'?1:uids[kind],code,confirmation:'注销账号',...extra},expect);
 const n=(table,where='1',...args)=>db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+where).get(...args).n;
 function seedData(){
  db.exec(`
   INSERT INTO comments(user_id,target_type,target_id,body,status) VALUES(1,'post','a','alice comment','visible'),(2,'post','a','other comment','visible');
   INSERT INTO likes(post_slug,user_id) VALUES('a',1),('a',2);
   INSERT INTO favorites(user_id,target_type,target_id) VALUES(1,'post','a'),(1,'quote','q1'),(2,'post','a');
   INSERT INTO member_profiles(user_id,avatar_key) VALUES(1,'yukino'),(2,'yui');
   INSERT INTO guestbook_entries(id,user_id,body) VALUES(10,1,'alice root'),(11,2,'other root');
   INSERT INTO guestbook_entries(id,user_id,parent_id,body) VALUES(12,2,10,'other user reply stays'),(13,1,11,'alice reply gone'),(14,1,10,'alice reply gone'),(15,2,11,'other root reply stays visible');
   INSERT INTO guestbook_likes(entry_id,user_id) VALUES(10,2),(11,1),(11,2),(12,2);
   INSERT INTO guestbook_reports(entry_id,user_id,reason) VALUES(10,2,'spam'),(11,1,'spam'),(11,3,'abuse');
   INSERT INTO commissions(id,user_id,category,title) VALUES('alice-ticket',1,'help','alice private'),('bob-ticket',2,'help','bob private');
   INSERT INTO commission_messages(commission_id,sender_role,body) VALUES('alice-ticket','owner','alice secret'),('alice-ticket','admin','reply to alice'),('bob-ticket','owner','bob secret');
   INSERT INTO admin_mfa(user_id,version,encrypted_secret,recovery_hashes,enrolled_at) VALUES(1,'v1','test-encrypted','[]',1),(3,'v3','test-admin-encrypted','[]',1);
   INSERT INTO admin_security_audit(actor_user_id,event,target) VALUES(1,'historical-event','non-identifying'),(3,'admin-event','non-identifying');
   INSERT INTO admin_mfa_pending(user_id,session_id,version,encrypted_secret,recovery_hashes,expires_at) SELECT 1,id,'v2','pending-encrypted','[]',9999999999 FROM sessions WHERE user_id=1 LIMIT 1;
   INSERT INTO login_codes(email,code_hash,expires_at,attempts,last_sent) VALUES('alice@example.invalid','own login hash',9999999999,0,0),('bob@example.invalid','other login hash',9999999999,0,0);
  `);
 }
 return {db,DB,env,sent,post,requestCode,confirm,n,seedData,setMailBehavior:v=>mailBehavior=v};
}

test('deletion proof requires same-origin verified ordinary account and exact expected user',async t=>{
 const {post,sent,n}=await fixture(t);
 const action={action:'request',expectedUserId:1};
 await post('guest',action,401);
 await post('admin',{...action,expectedUserId:3},403);
 await post('former',{...action,expectedUserId:4},403);
 await post('unverified',{...action,expectedUserId:5},403);
 await post('alice',action,403,{origin:'https://foreign.invalid'});
 await post('alice',action,403,{origin:'null'});
 await post('bob',action,409);
 await post('alice',{...action,junk:'x'.repeat(3000)},413);
 await post('alice',action,413,{'content-length':'4000'});
 assert.equal(sent.length,0);assert.equal(n('account_deletion_codes'),0);assert.equal(n('users'),5);
});
test('separate purpose-bound short-lived code: no deletion on issue, login and other session/account cannot reuse proof',async t=>{
 const {post,requestCode,confirm,db,sent,n}=await fixture(t);
 const expiryBefore=Math.floor(Date.now()/1000)+600;
 await requestCode();
 const record=db.prepare('SELECT * FROM account_deletion_codes WHERE user_id=1').get();
 assert.equal(n('users'),5);assert.equal(record.code_hash.length,64);
 assert.notEqual(record.code_hash,sent[0].code);assert.ok(record.expires_at>=expiryBefore-1&&record.expires_at<=expiryBefore+2);
 assert.match(sent[0].subject,/体验服.*账号注销验证/);
 assert.equal(sent[0].to,'alice@example.invalid');
 await post('alice',{action:'request',expectedUserId:1},429);
 assert.equal(sent.length,1);
 await confirm('alice2',sent[0].code,400);
 await confirm('bob',sent[0].code,400);
 await confirm('alice',sent[0].code,400,{confirmation:'delete'});
 await confirm('alice',sent[0].code,409,{expectedUserId:2});
 const loginCode=sent[0].code==='000001'?'000002':'000001';
 db.prepare('INSERT INTO login_codes(email,code_hash,expires_at,attempts,last_sent) VALUES(?,?,?,?,?)').run('alice@example.invalid',await sha256(JSON.stringify(['existing-login','alice@example.invalid',loginCode,'local-delete-test-secret'])),record.expires_at,0,0);
 await confirm('alice',loginCode,400);
 assert.equal(n('users'),5);assert.equal(n('login_codes',"email='alice@example.invalid'"),1);
});
for(const [legacy,foreignKeys] of [[false,true],[true,true],[true,false]])test('confirmed deletion cleans only own data, preserves others and hides orphan replies'+(legacy?foreignKeys?' (legacy no baseline FK)':' (FK disabled simulation)':' (fresh FK)'),async t=>{
 const {requestCode,confirm,post,db,n,seedData}=await fixture(t,{legacy,foreignKeys});seedData();await requestCode();
 const result=await confirm();
 assert.deepEqual(result.d,{ok:true,deleted:true});
 assert.match(result.r.headers.get('set-cookie'),/session=; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=0/);
 assert.equal(n('users','id=1'),0);assert.equal(n('users','id=2'),1);assert.equal(n('account_deletion_codes','user_id=1'),0);
 assert.equal(n('auth_session_devices','session_id=?',await sha256('1'.repeat(64))),0);
 assert.equal(n('auth_session_devices','session_id=?',await sha256('a'.repeat(64))),0);
 assert.equal(n('auth_session_devices','session_id=?',await sha256('2'.repeat(64))),1);
 assert.equal(n('admin_mfa','user_id=1'),0);assert.equal(n('admin_mfa','user_id=3'),1);
 assert.equal(n('admin_mfa_pending','user_id=1'),0);
 assert.equal(db.prepare("SELECT actor_user_id FROM admin_security_audit WHERE event='historical-event'").get().actor_user_id,null);
 assert.equal(db.prepare("SELECT actor_user_id FROM admin_security_audit WHERE event='admin-event'").get().actor_user_id,3);
 for(const table of ['sessions','comments','likes','favorites','member_profiles','guestbook_entries','guestbook_likes','guestbook_reports','commissions'])assert.equal(n(table,'user_id=1'),0,table);
 assert.equal(n('commission_messages',"commission_id='alice-ticket'"),0);
 assert.equal(n('commission_messages',"commission_id='bob-ticket'"),1);
 assert.equal(n('login_codes',"email='alice@example.invalid'"),0);assert.equal(n('login_codes',"email='bob@example.invalid'"),1);
 const detached=db.prepare('SELECT user_id,parent_id,body,status FROM guestbook_entries WHERE id=12').get();
 assert.equal(detached.user_id,2);assert.equal(detached.parent_id,null);assert.equal(detached.body,'other user reply stays');assert.equal(detached.status,'hidden');
 assert.equal(db.prepare('SELECT status FROM guestbook_entries WHERE id=15').get().status,'visible');
 assert.equal(n('guestbook_entries','id=11'),1);assert.equal(n('guestbook_likes','entry_id=10'),0);assert.equal(n('guestbook_likes','entry_id=12'),1);
 assert.equal(n('guestbook_reports','entry_id=10'),0);assert.equal(n('guestbook_reports','entry_id=11 AND user_id=3'),1);
 assert.equal(n('comments','user_id=2'),1);assert.equal(n('likes','user_id=2'),1);assert.equal(n('favorites','user_id=2'),1);assert.equal(n('member_profiles','user_id=2'),1);
 // In-flight interaction using an account read before the deletion cannot
 // reinsert orphan data even in the historical schema without foreign keys.
 assert.throws(()=>db.exec("INSERT INTO likes(post_slug,user_id) VALUES('race',1)"),/account no longer exists/);
 assert.throws(()=>db.exec("INSERT INTO favorites(user_id,target_type,target_id) VALUES(1,'post','race')"),/account no longer exists/);
 await post('alice2',{action:'request',expectedUserId:1},401);
 await confirm('alice',undefined,401);
});
test('six wrong codes and expired proof are non-destructive; rate/cooldown enforced',async t=>{
 const {requestCode,confirm,sent,db,n,post}=await fixture(t);await requestCode();
 const code=sent[0].code,wrong=code==='000000'?'000001':'000000';
 for(let i=0;i<6;i++){
  const r=await confirm('alice',wrong,400);assert.equal(r.d.remaining,5-i);
 }
 await confirm('alice',code,400);assert.equal(n('users','id=1'),1);
 db.prepare('UPDATE account_deletion_codes SET attempts=0,expires_at=0 WHERE user_id=1').run();
 await confirm('alice',code,400);assert.equal(n('users','id=1'),1);
 await post('alice',{action:'request',expectedUserId:1},429);
});
test('rollback of any destructive operation leaves entire original account and proof intact',async t=>{
 const {requestCode,confirm,db,n,seedData}=await fixture(t);seedData();await requestCode();
 db.exec("CREATE TRIGGER simulated_delete_failure BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT,'simulated failure'); END;");
 await confirm('alice',undefined,503);
 assert.equal(n('users','id=1'),1);assert.equal(n('sessions','user_id=1'),2);assert.equal(n('auth_session_devices'),6);assert.equal(n('admin_mfa','user_id=1'),1);assert.equal(n('admin_security_audit','actor_user_id=1'),1);assert.equal(n('commission_messages',"commission_id='alice-ticket'"),2);assert.equal(n('guestbook_entries','id=10'),1);
 assert.equal(db.prepare('SELECT status FROM guestbook_entries WHERE id=12').get().status,'visible');
 assert.equal(db.prepare('SELECT claim_token FROM account_deletion_codes WHERE user_id=1').get().claim_token,'');
 db.exec('DROP TRIGGER simulated_delete_failure');
 // A silent IGNORE must not commit partial deletion either.
 db.exec("CREATE TRIGGER simulated_user_ignore BEFORE DELETE ON users BEGIN SELECT RAISE(IGNORE); END;");
 await confirm('alice',undefined,503);assert.equal(n('users','id=1'),1);assert.equal(n('sessions','user_id=1'),2);assert.equal(n('guestbook_entries','id=10'),1);
 db.exec('DROP TRIGGER simulated_user_ignore');
 db.exec("CREATE TRIGGER simulated_reply_ignore BEFORE UPDATE ON guestbook_entries WHEN OLD.id=12 BEGIN SELECT RAISE(IGNORE); END;");
 await confirm('alice',undefined,503);assert.equal(n('guestbook_entries','id=12'),1);assert.equal(db.prepare('SELECT parent_id FROM guestbook_entries WHERE id=12').get().parent_id,10);
 db.exec('DROP TRIGGER simulated_reply_ignore');
 await confirm();assert.equal(n('users','id=1'),0);
});
test('concurrent confirms cannot consume proof twice; pre-claim session revocation invalidates all deletion writes',async t=>{
 const {requestCode,confirm,post,sent,DB,db,n}=await fixture(t);await requestCode();
 const original=DB.batch;
 DB.batch=async function(stmts){db.prepare('DELETE FROM sessions WHERE id=?').run(await sha256('1'.repeat(64)));return original.call(this,stmts)};
 await confirm('alice',undefined,400);assert.equal(n('users','id=1'),1);
 DB.batch=original;
 db.prepare('INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)').run(await sha256('1'.repeat(64)),1,'2099-01-01 00:00:00');
 const data={action:'confirm',expectedUserId:1,code:sent[0].code,confirmation:'注销账号'};
 const results=await Promise.all(Array.from({length:3},()=>post('alice',data)));
 assert.equal(results.filter(x=>x.r.status===200&&x.d.deleted).length,1);
 assert.equal(n('users','id=1'),0);
});
test('mail reject does not leave a challenge; ambiguous delivery can be verified, role promotion prevents deletion',async t=>{
 const {post,confirm,setMailBehavior,n,db,env}=await fixture(t);
 const data={action:'request',expectedUserId:1};
 setMailBehavior('reject');await post('alice',data,502);assert.equal(n('account_deletion_codes'),0);
 setMailBehavior('timeout');const unknown=await post('alice',data,202);assert.equal(unknown.d.delivery,'unconfirmed');assert.equal(n('account_deletion_codes'),1);
 db.prepare("UPDATE users SET role='admin' WHERE id=1").run();await confirm('alice',undefined,403);assert.equal(n('users','id=1'),1);
 db.prepare("UPDATE users SET role='user' WHERE id=1").run();env.ADMIN_EMAIL='alice@example.invalid';await confirm('alice',undefined,403);
 assert.equal(n('users','id=1'),1);
});

// Additive progress table is optional for old releases; exercise real guarded
// account deletion on a migrated legacy database with foreign keys disabled.
test('confirmed account deletion transaction removes own cloud progress only',async t=>{
 const {db,n,requestCode,confirm}=await fixture(t,{legacy:true,foreignKeys:false});
 db.exec(readFileSync(new URL('../migrations/0009_member_progress.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO member_progress(user_id,enabled,checked) VALUES(1,1,'[]'),(2,1,'[]')");
 await requestCode();await confirm();
 assert.equal(n('member_progress','user_id=1'),0);assert.equal(n('member_progress','user_id=2'),1);
 assert.throws(()=>db.exec("INSERT INTO member_progress(user_id,enabled) VALUES(1,1)"),/account no longer exists/);
});

test('former administrator deletion clears only owner-private recovery drafts on a legacy FK-off database',async t=>{
 const {db,n,requestCode,confirm}=await fixture(t,{legacy:true,foreignKeys:false});
 db.exec(readFileSync(new URL('../migrations/0010_article_writing.sql',import.meta.url),'utf8'));
 db.prepare("INSERT INTO article_workspaces(id,owner_id,slug,title,description,tags,content) VALUES(?,?,'test','draft','','','private')").run('a'.repeat(32),1);
 db.prepare("INSERT INTO article_workspaces(id,owner_id,slug,title,description,tags,content) VALUES(?,?,'test','draft','','','other private')").run('b'.repeat(32),2);
 db.exec("INSERT INTO articles(slug,title,content,status) VALUES('public-fixture','Public fixture','Public text','published')");
 const articles=n('articles'),versions=n('article_versions');
 await requestCode();await confirm();
 assert.equal(n('article_workspaces','owner_id=1'),0);assert.equal(n('article_workspaces','owner_id=2'),1);
 assert.equal(n('articles'),articles);assert.equal(n('article_versions'),versions);
});
