import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {onRequestGet,onRequestPost} from '../functions/api/admin/users.js';
import {sha256} from '../functions/api/_lib.js';
import {totp,newSecret,encryptSecret} from '../functions/api/auth/_admin-security.js';
const base='https://preview.oregairu.top',key='1234567890abcdef'.repeat(4);
async function fixture(t,{foreignKeys=true}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 db.exec('PRAGMA foreign_keys='+(foreignKeys?'ON':'OFF'));
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return {results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return {meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={DB,CODE_PEPPER:'local-delete-fixture',ADMIN_EMAIL:'admin@example.invalid,other-admin@example.invalid',ADMIN_MFA_KEY:key};
 const cookies={},now=Math.floor(Date.now()/1000),secret=newSecret(),version='version-fixture',step=Math.floor(now/30);
 for(const [id,name,role] of [[1,'admin','user'],[2,'alice','user'],[3,'bob','user'],[4,'former','admin'],[5,'other-admin','user']]){
  db.prepare('INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES(?,?,?,?,?,1)').run(id,name+'@example.invalid','dummy',name,role);
  const token=String(id).repeat(64),sid=await sha256(token);cookies[name]='session='+token;
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").run(sid,id,'2099-01-01 00:00:00');
  db.prepare('INSERT INTO auth_session_devices(session_id,method,label,authenticated_at,mfa_version,mfa_until) VALUES(?,?,?,?,?,?)').run(sid,'password','fixture',now,id===1?version:null,id===1?now+3600:0);
 }
 db.prepare('INSERT INTO admin_mfa(user_id,version,encrypted_secret,recovery_hashes,last_totp_step,enrolled_at) VALUES(?,?,?,?,?,?)').run(1,version,await encryptSecret(secret,key,1,version),'[]',step-2,now);
 const code=await totp(secret,step);
 async function call(name,method,body,expected,params='',headers={}){
  const request=new Request(base+'/api/admin/users'+params,{method,headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.5',...(cookies[name]?{cookie:cookies[name]}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const response=await (method==='GET'?onRequestGet:onRequestPost)({request,env}),data=await response.json();
  assert.equal(response.status,expected,JSON.stringify(data));assert.match(response.headers.get('cache-control'),/no-store, private/);return data;
 }
 const post=(name='admin',expected=200,extra={},headers={})=>call(name,'POST',{action:'delete',targetId:2,expectedActorId:1,expectedEmail:'alice@example.invalid',reason:'request',confirmation:'删除账号',code,...extra},expected,'',headers);
 const count=(table,where='1')=>db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+where).get().n;
 function seed(){
  db.exec(`
   INSERT INTO comments(user_id,target_type,target_id,body,status) VALUES(2,'post','a','alice comment','visible'),(3,'post','a','bob comment','visible');
   INSERT INTO likes(post_slug,user_id) VALUES('a',2),('a',3);
   INSERT INTO favorites(user_id,target_type,target_id) VALUES(2,'post','a'),(3,'post','a');
   INSERT INTO member_profiles(user_id,avatar_key) VALUES(2,'yukino'),(3,'yui');
   INSERT INTO guestbook_entries(id,user_id,body) VALUES(10,2,'alice root'),(11,3,'bob root');
   INSERT INTO guestbook_entries(id,user_id,parent_id,body) VALUES(12,3,10,'bob reply stays');
   INSERT INTO guestbook_likes(entry_id,user_id) VALUES(10,3),(11,2),(11,3);
   INSERT INTO guestbook_reports(entry_id,user_id,reason) VALUES(10,3,'spam'),(11,2,'spam');
   INSERT INTO commissions(id,user_id,category,title) VALUES('alice-ticket',2,'help','alice private'),('bob-ticket',3,'help','bob private');
   INSERT INTO commission_messages(commission_id,sender_role,body) VALUES('alice-ticket','owner','alice secret'),('bob-ticket','owner','bob secret');
   INSERT INTO login_codes(email,code_hash,expires_at,attempts,last_sent) VALUES('alice@example.invalid','own login hash',9999999999,0,0);
   INSERT INTO account_deletion_codes(user_id,session_hash,code_hash,expires_at,last_sent) SELECT 2,id,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',9999999999,0 FROM sessions WHERE user_id=2;
  `);
 }
 return {db,env,call,post,count,seed,code,step};
}
test('search/admin-only private list, bounded cursor pagination, effective and historical admin protection',async t=>{
 const f=await fixture(t);
 await f.call('guest','GET',undefined,403);
 await f.call('alice','GET',undefined,403);
 const d=await f.call('admin','GET',undefined,200);
 assert.ok(d.mfaReady);assert.equal(d.users.length,5);assert.deepEqual(d.users.filter(u=>u.protected).map(u=>u.id),[5,4,1]);
 assert.ok(!JSON.stringify(d).includes('password_hash'));assert.ok(!JSON.stringify(d).includes('encrypted_secret'));
 assert.equal((await f.call('admin','GET',undefined,200,'?q=alice')).users[0].id,2);
 assert.equal((await f.call('admin','GET',undefined,200,'?q=%25')).users.length,0);
 await f.call('admin','GET',undefined,400,'?before=-1');
 for(let i=6;i<36;i++)f.db.prepare('INSERT INTO users(email,password_hash,name) VALUES(?,?,?)').run('u'+i+'@example.invalid','dummy','User '+i);
 const first=await f.call('admin','GET',undefined,200);assert.equal(first.users.length,20);assert.equal(first.nextBefore,16);
 const second=await f.call('admin','GET',undefined,200,'?before='+first.nextBefore);assert.equal(second.users.length,15);assert.equal(second.nextBefore,null);
 assert.ok(first.users.every(u=>u.id>second.users[0].id));
});
test('deletion requires exact account, same origin, explicit confirmation and fresh MFA',async t=>{
 const f=await fixture(t);
 await f.post('guest',403);
 await f.post('alice',403);
 await f.post('admin',403,{}, {origin:'https://oregairu.top'});
 await f.post('admin',409,{expectedActorId:3});
 await f.post('admin',400,{confirmation:'yes'});
 await f.post('admin',400,{reason:'raw private text'});
 await f.post('admin',409,{expectedEmail:'bob@example.invalid'});
 await f.post('admin',403,{targetId:1,expectedEmail:'admin@example.invalid'});
 await f.post('admin',403,{targetId:4,expectedEmail:'former@example.invalid'});
 await f.post('admin',403,{targetId:5,expectedEmail:'other-admin@example.invalid'});
 await f.post('admin',400,{code:f.code==='000000'?'111111':'000000'});
 assert.equal(f.count('users'),5);
 assert.equal(f.count('admin_security_audit'),0);
 f.db.exec('UPDATE auth_session_devices SET mfa_until=0 WHERE mfa_version IS NOT NULL');
 await f.post('admin',403);
 f.db.exec('DELETE FROM admin_mfa');
 await f.post('admin',403);
});
for(const foreignKeys of [true,false])test('atomic deletion preserves unrelated content, revokes sessions and allows same email new identity: FK='+foreignKeys,async t=>{
 const f=await fixture(t,{foreignKeys});f.seed();
 const d=await f.post();assert.deepEqual(d,{ok:true,deleted:true,targetId:2,actorId:1});
 for(const table of ['sessions','comments','likes','favorites','member_profiles','guestbook_entries','guestbook_likes','guestbook_reports','commissions','account_deletion_codes'])assert.equal(f.count(table,'user_id=2'),0,table);
 assert.equal(f.count('users','id=2'),0);assert.equal(f.count('users','id=3'),1);
 assert.equal(f.count('commission_messages',"commission_id='alice-ticket'"),0);
 assert.equal(f.count('commission_messages',"commission_id='bob-ticket'"),1);
 assert.equal(f.count('login_codes',"email='alice@example.invalid'"),0);
 const row=f.db.prepare('SELECT parent_id,status,body FROM guestbook_entries WHERE id=12').get();assert.equal(row.parent_id,null);assert.equal(row.status,'hidden');assert.equal(row.body,'bob reply stays');
 const audit=f.db.prepare("SELECT actor_user_id,event,target FROM admin_security_audit WHERE event='user.deleted'").get();
 assert.equal(audit.actor_user_id,1);assert.equal(audit.target,'user:2:request');
 await f.post('admin',400,{targetId:3,expectedEmail:'bob@example.invalid'});
 const inserted=f.db.prepare("INSERT INTO users(email,password_hash,name) VALUES('alice@example.invalid','new-hash','Alice new')").run();assert.ok(Number(inserted.lastInsertRowid)>5);
 await f.post('admin',404);
 assert.equal(f.count('users',"email='alice@example.invalid'"),1);
});
test('failed cleanup aborts the entire transaction and leaves MFA code unconsumed',async t=>{
 const f=await fixture(t);f.seed();
 f.db.exec("CREATE TRIGGER test_block_delete BEFORE DELETE ON likes WHEN OLD.user_id=2 BEGIN SELECT RAISE(IGNORE); END;");
 await f.post('admin',503);
 assert.equal(f.count('users','id=2'),1);assert.equal(f.count('comments','user_id=2'),1);assert.equal(f.count('sessions','user_id=2'),1);
 assert.equal(f.count('admin_security_audit'),0);
 assert.equal(f.db.prepare('SELECT last_totp_step FROM admin_mfa WHERE user_id=1').get().last_totp_step,f.step-2);
 f.db.exec('DROP TRIGGER test_block_delete');
 await f.post();
});
