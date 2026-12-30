import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet as get,onRequestPost as post} from '../functions/api/profile.js';
import {onRequestGet as avatar} from '../functions/api/avatar.js';
import {onRequestGet as me} from '../functions/api/me.js';
import {onRequestGet as activity} from '../functions/api/my-activity.js';
import {onRequestGet as comments} from '../functions/api/comments.js';
import {onRequestGet as guestbook} from '../functions/api/guestbook.js';
import {onRequestGet as commissions} from '../functions/api/commissions.js';
import {sha256} from '../functions/api/_lib.js';
import {validWebP,parseCustomImage,validateNickname,displayNickname,avatarFields} from '../functions/api/_profiles.js';
import {stripCanvasWebP} from '../src/scripts/avatar-webp.mjs';

const base='https://preview.oregairu.top';
// Actual encoded 192x192 solid-color WebP (lossy VP8 and lossless VP8L).
const lossy=Buffer.from('UklGRooAAABXRUJQVlA4IH4AAAAQCwCdASrAAMAAPm02mUmkIyKhIEgAgA2JaW7hdqlwAACs3oq4QZBDVUmu20XCDIIaqk122i4QZBDVUmu20XCDIIaqk122i4QZBDVUmu20XCDIIaqk122i4QZBDVUmu0wAAP7/LVv/7UwSRlL//htVZNcVjoMg6EAAAAAAAAA=','base64');
const lossless=Buffer.from('UklGRiYAAABXRUJQVlA4TBkAAAAvv8AvAAdQt0LVsv8BIUHC//cmI/qf9r8/AA==','base64');
const url=bytes=>'data:image/webp;base64,'+bytes.toString('base64');
async function fixture(t,withProfile=true){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of ['0001_init.sql','0002_auth_rate_limits.sql','0003_guestbook.sql','0004_commissions.sql',...(withProfile?['0005_member_profiles.sql']:[])])
  db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v.map(x=>x instanceof ArrayBuffer?new Uint8Array(x):x);return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return{results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return {results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return{meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},
  async batch(stmts){db.exec('BEGIN');try{const result=stmts.map(s=>s.execute());db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}};
 const env={DB,CODE_PEPPER:'fixture-only',ADMIN_EMAIL:'owner@example.invalid'};
 const cookies={};
 const users=[['alice','alice@example.invalid','旧昵称','admin',1],['bob','bob@example.invalid','legacy@example.invalid','user',1],['owner','owner@example.invalid','站长','user',1],['unverified','unverified@example.invalid',null,'user',0]];
 for(const [i,[key,email,name,role,verified]] of users.entries()){
  const id=i+1;db.prepare('INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES(?,?,?,?,?,?)').run(id,email,'old-hash',name,role,verified);
  const token=String(id).repeat(64);db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,datetime('now','+1 day'))").run(await sha256(token),id);cookies[key]='session='+token;
 }
 function req(path,method='GET',key,body,origin=base){
  return new Request(base+path,{method,headers:{'content-type':'application/json',origin,...(cookies[key]?{cookie:cookies[key]}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 }
 async function call(handler,path,method,key,body,expected=200,origin=base){
  const response=await handler({env,request:req(path,method,key,body,origin)});
  assert.match(response.headers.get('cache-control'),/no-store/);
  if(expected!==response.status)assert.fail('Unexpected status '+response.status+': '+await response.text());
  return response;
 }
 const save=(key,body,expected=200,origin=base)=>call(post,'/api/profile','POST',key,body,expected,origin).then(r=>r.json());
 const profile=(key,expected=200)=>call(get,'/api/profile','GET',key,undefined,expected).then(r=>r.json());
 return {db,env,save,profile,call,req};
}
test('profile helpers normalize nicknames, reject reserved/unsafe aliases and validate exact WebP structure',()=>{
 assert.equal(validateNickname(' 雪乃同学 '),'雪乃同学');
 assert.equal(validateNickname('E\u0301tude'),'Étude');assert.equal(validateNickname('badminton'),'badminton');
 for(const invalid of ['a','甲'.repeat(21),'站　长','A D M I N','官方客服','自己@example.invalid','name＠example.invalid','<script>','跳\u202e过','https://site.invalid'])assert.equal(validateNickname(invalid),null,invalid);
 assert.equal(displayNickname('x'),'x');assert.equal(displayNickname('private@example.invalid'),'部室成员');
 assert.equal(displayNickname('站长'),'部室成员');
 assert.equal(validWebP(lossy),true);assert.equal(validWebP(lossless),true);assert.ok(parseCustomImage(url(lossy)));assert.ok(parseCustomImage(url(lossless)));
 const wrongDim=Buffer.from(lossy);wrongDim[26]=1;
 const wrongLength=Buffer.from(lossy);wrongLength[4]++;
 const animation=Buffer.from(lossy);animation.write('VP8X',12);
 const metadata=Buffer.concat([lossy,Buffer.from('EXIF\x00\x00\x00\x00')]);metadata.writeUInt32LE(metadata.length-8,4);
 const badLossless=Buffer.from(lossless);badLossless[24]|=0x20;
 for(const bytes of [wrongDim,wrongLength,animation,metadata,badLossless,Buffer.alloc(61441),Buffer.from('<svg/>')])assert.equal(validWebP(bytes),false);
 for(const input of ['https://example.invalid/avatar.webp','data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,'+lossy.toString('base64'),'data:image/webp;base64,???','data:image/webp;base64,'+'A'.repeat(100000)])assert.equal(parseCustomImage(input),null);
});
test('Chrome canvas VP8X+ICCP wrapper becomes strict static WebP with no metadata or animation',()=>{
 const chunk=(name,payload)=>{const h=Buffer.alloc(8);h.write(name);h.writeUInt32LE(payload.length,4);return Buffer.concat([h,payload,...(payload.length%2?[Buffer.alloc(1)]:[])])};
 const wrap=(...chunks)=>{const header=Buffer.from('RIFF0000WEBP');const out=Buffer.concat([header,...chunks]);out.writeUInt32LE(out.length-8,4);return out;};
 const extended=Buffer.from([0x20,0,0,0,191,0,0,191,0,0]);
 const withICC=wrap(chunk('VP8X',extended),chunk('ICCP',Buffer.from('test-profile')),lossy.subarray(12));
 assert.equal(validWebP(withICC),false); // server still rejects extended containers
 assert.deepEqual(Buffer.from(stripCanvasWebP(withICC)),lossy);
 assert.equal(validWebP(stripCanvasWebP(withICC)),true);
 assert.equal(validWebP(stripCanvasWebP(lossless)),true);
 const animated=Buffer.from(extended);animated[0]|=2;
 assert.throws(()=>stripCanvasWebP(wrap(chunk('VP8X',animated),lossy.subarray(12))));
 assert.throws(()=>stripCanvasWebP(wrap(chunk('ANIM',Buffer.alloc(6)),lossy.subarray(12))));
 assert.equal(avatarFields(1,{avatar_key:'haruno'}).avatarUrl,'/avatars/haruno-v3.webp');
});
test('missing migration fallback, verified session, account race and same-origin protections',async t=>{
 const {db,profile,save,call}=await fixture(t,false);
 assert.equal((await profile('alice')).profileAvailable,false);
 assert.equal((await profile('alice')).user.avatarKey,'club');
 await profile(undefined,401);await profile('unverified',403);
 const data={expectedUserId:1,nickname:'新昵称',avatarKey:'yukino'};
 await save('alice',data,503);assert.equal(db.prepare('SELECT name FROM users WHERE id=1').get().name,'旧昵称');
 await save('alice',{...data,expectedUserId:2},409);
 await save('alice',data,403,'https://wrong.invalid');
 await save('unverified',{...data,expectedUserId:4},403);
 const m=await (await call(me,'/api/me','GET','alice')).json();assert.equal(m.user.avatarUrl,'/avatars/club.webp');assert.equal(m.user.role,'user');
});
test('persisted custom images revoke old URLs, preserve avatar without bytes, reset to role preset, preserve passwords and roles',async t=>{
 const {db,profile,save,call}=await fixture(t);
 const first=await profile('alice');assert.equal(first.user.avatarKey,'club');assert.equal(first.profileAvailable,true);
 assert.equal(first.user.role,'user'); // configured allowlist authoritative
 const changed=await save('alice',{expectedUserId:1,nickname:'雪乃同学',avatarKey:'custom',customImage:url(lossy),role:'admin',email:'other@example.invalid',password:'bad'});
 assert.equal(changed.user.nickname,'雪乃同学');assert.equal(changed.user.customAvatar,true);
 assert.match(changed.user.avatarUrl,/^\/api\/avatar\?id=1&v=[a-f0-9]{32}$/);
 const old=changed.user.avatarUrl;
 const photo=await call(avatar,old,'GET');
 assert.equal(photo.headers.get('content-type'),'image/webp');assert.deepEqual(Buffer.from(await photo.arrayBuffer()),lossy);
 const wrong=old.replace(/.$/,old.at(-1)==='f'?'0':'f');await call(avatar,wrong,'GET',null,undefined,404);
 const kept=await save('alice',{expectedUserId:1,nickname:'同学雪乃',avatarKey:'custom'});assert.equal(kept.user.avatarUrl,old);
 const fresh=await save('alice',{expectedUserId:1,nickname:'同学雪乃',avatarKey:'custom',customImage:url(lossless)});
 assert.notEqual(fresh.user.avatarUrl,old);await call(avatar,old,'GET',null,undefined,404);
 const reset=await save('alice',{expectedUserId:1,nickname:'同学雪乃',avatarKey:'yui'});
 assert.equal(reset.user.avatarUrl,'/avatars/yui.webp');assert.equal(reset.user.customAvatar,false);
 await call(avatar,fresh.user.avatarUrl,'GET',null,undefined,404);
 assert.equal(db.prepare('SELECT avatar_blob FROM member_profiles WHERE user_id=1').get().avatar_blob,null);
 await save('alice',{expectedUserId:1,nickname:'同学雪乃',avatarKey:'custom'},400);
 const row=db.prepare('SELECT name,email,password_hash,role FROM users WHERE id=1').get();
 assert.equal(row.name,'同学雪乃');assert.equal(row.email,'alice@example.invalid');assert.equal(row.password_hash,'old-hash');assert.equal(row.role,'admin');
 // Avatar-only update preserves a legacy full-email alias without exposing it.
 const bob=await profile('bob');assert.equal(bob.user.nickname,'部室成员');
 const bobUpdated=await save('bob',{expectedUserId:2,nickname:bob.user.nickname,avatarKey:'iroha'});
 assert.equal(bobUpdated.user.nickname,'部室成员');assert.equal(db.prepare('SELECT name FROM users WHERE id=2').get().name,'legacy@example.invalid');
});
test('public comments and guestbook show safe nickname/avatar, private tickets only enrich authorized admin, personal center stays compatible',async t=>{
 const {db,save,call}=await fixture(t);
 await save('alice',{expectedUserId:1,nickname:'部员雪乃',avatarKey:'custom',customImage:url(lossy)});
 const stored=db.prepare('SELECT avatar_version FROM member_profiles WHERE user_id=1').get();
 const av='/api/avatar?id=1&v='+stored.avatar_version;
 db.prepare("INSERT INTO comments(user_id,target_type,target_id,body) VALUES(1,'post','core-concepts','留言'),(2,'post','core-concepts','补充')").run();
 db.prepare("INSERT INTO guestbook_entries(user_id,body) VALUES(1,'公开留言'),(2,'补充')").run();
 const ticket='a'.repeat(32);
 db.prepare("INSERT INTO commissions(id,user_id,category,title) VALUES(?,1,'help','私信')").run(ticket);
 const c=await (await call(comments,'/api/comments?slug=core-concepts','GET')).json();
 assert.equal(c.comments[0].avatarUrl,av);assert.equal(c.comments[0].nickname,'部员雪乃');assert.equal(c.comments[1].nickname,'部室成员');assert.doesNotMatch(JSON.stringify(c),/example\.invalid|password_hash|email/);
 const board=await (await call(guestbook,'/api/guestbook','GET')).json();
 assert.equal(board.entries[1].avatarUrl,av);assert.equal(board.entries[0].nickname,'部室成员');assert.doesNotMatch(JSON.stringify(board),/example\.invalid|password_hash|owner_id|email/);
 const viewer=(await (await call(guestbook,'/api/guestbook','GET','alice')).json()).viewer;assert.equal(viewer.id,1);assert.equal(viewer.avatarUrl,av);assert.equal(viewer.nickname,'部员雪乃');
 const self=await (await call(me,'/api/me','GET','alice')).json();assert.equal(self.user.avatarUrl,av);
 const ownActivity=await (await call(activity,'/api/my-activity','GET','alice')).json();assert.equal(ownActivity.user.avatarUrl,av);
 const mine=await (await call(commissions,'/api/commissions?id='+ticket,'GET','alice')).json();assert.equal(mine.ticket.title,'私信');assert.equal(mine.ticket.profile_id,undefined);
 await call(commissions,'/api/commissions?id='+ticket,'GET','bob',undefined,404);
 const admin=await (await call(commissions,'/api/commissions?admin=1','GET','owner')).json();assert.equal(admin.tickets[0].avatarUrl,av);assert.equal(admin.tickets[0].nickname,'部员雪乃');assert.doesNotMatch(JSON.stringify(admin),/profile_id|example\.invalid|email/);
});
test('transaction rolls back partial updates, malformed image/oversized body/invalid names fail closed',async t=>{
 const {db,save,call}=await fixture(t);
 const initial={expectedUserId:1,nickname:'合法昵称',avatarKey:'club'};
 await save('alice',{...initial,nickname:'站长'},400);
 await save('alice',{...initial,avatarKey:'custom',customImage:'data:image/svg+xml;base64,AAAA'},400);
 await save('alice',{...initial,avatarKey:'custom',customImage:'data:image/webp;base64,'+'A'.repeat(100000)},413);
 db.exec("CREATE TRIGGER deny_avatar BEFORE INSERT ON member_profiles BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 await save('alice',{...initial,avatarKey:'yukino'},503);
 assert.equal(db.prepare('SELECT name FROM users WHERE id=1').get().name,'旧昵称');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM member_profiles').get().n,0);
 db.exec('DROP TRIGGER deny_avatar');
 await save('alice',initial);
 assert.equal(db.prepare('SELECT name FROM users WHERE id=1').get().name,'合法昵称');
 // Missing/invalid public image ids are indistinguishable, do not reveal users.
 await call(avatar,'/api/avatar?id=1','GET',null,undefined,404);
 await call(avatar,'/api/avatar?id=999&v='+'a'.repeat(32),'GET',null,undefined,404);
});
