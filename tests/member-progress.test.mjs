import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sha256} from '../functions/api/_lib.js';
import {onRequestGet,onRequestPost} from '../functions/api/me/progress.js';
async function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of ['0001_init.sql','0009_member_progress.sql'])db.exec(readFileSync('migrations/'+file,'utf8'));
 db.exec("PRAGMA foreign_keys=OFF; INSERT INTO users(id,email,password_hash,name,email_verified) VALUES(1,'a@example.invalid','dummy','A',1),(2,'b@example.invalid','dummy','B',1)");
 const tokens=['a','b','c'].map(x=>x.repeat(64));for(let i=0;i<3;i++)db.prepare('INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)').run(await sha256(tokens[i]),i===1?2:1,'2099-01-01 00:00:00');
 const DB={prepare(sql){let args=[];return{bind(...a){args=a;return this},first(){return db.prepare(sql).get(...args)||null},all(){return {results:db.prepare(sql).all(...args)}},run(){const r=db.prepare(sql).run(...args);return{meta:{changes:r.changes}}}}}};
 const endpoint='https://preview.oregairu.top/api/me/progress';
 async function req(token,post,expected=200,origin='https://preview.oregairu.top'){
  const request=new Request(endpoint,{method:post?'POST':'GET',headers:{...(token!==null?{cookie:'session='+tokens[token]}:{}),origin,'content-type':'application/json'},...(post?{body:JSON.stringify(post)}:{})});
  const r=await (post?onRequestPost:onRequestGet)({request,env:{DB}}),data=await r.json();assert.equal(r.status,expected,JSON.stringify(data));assert.match(r.headers.get('cache-control'),/no-store, private/);return data;
 }
 return {db,req};
}
test('opt-in, fixed identity, CSRF, whitelist, no implicit upload and same-account device sync',async t=>{
 const {db,req}=await fixture(t);await req(null,null,401);assert.equal((await req(0,null)).enabled,false);assert.equal(db.prepare('SELECT COUNT(*) n FROM member_progress').get().n,0);
 await req(0,{action:'set',userId:1,checked:['s1-1'],active:true},409);
 await req(1,{action:'enable',userId:1,checked:[],reading:[]},409);
 await req(0,{action:'enable',userId:1,checked:[],reading:[]},403,'https://oregairu.top');
 await req(0,{action:'enable',userId:1,checked:['s3-13'],reading:[]},400);
 const enabled=await req(0,{action:'enable',userId:1,checked:[],reading:[]});assert.deepEqual(enabled.checked,[]);
 await req(0,{action:'set',userId:1,checked:['s1-1','v-6.5'],active:true});
 assert.deepEqual((await req(2,null)).checked,['s1-1','v-6.5']);assert.deepEqual((await req(1,null)).checked,[]);
 await req(2,{action:'enable',userId:1,checked:['s2-1'],reading:[]});
 assert.deepEqual((await req(0,null)).checked,['s1-1','v-6.5','s2-1']);
 await req(0,{action:'set',userId:1,checked:['s1-1'],active:false});
 assert.deepEqual((await req(2,null)).checked,['v-6.5','s2-1']);
});
test('reading uses maximum progress; removing and disabling never affects other account; no unknown slugs',async t=>{
 const {db,req}=await fixture(t);for(let i=0;i<2;i++)await req(i,{action:'enable',userId:i+1,checked:[],reading:[{slug:'core-concepts',percent:45}]});
 await req(0,{action:'reading',userId:1,slug:'not-published',percent:15},400);
 await req(0,{action:'reading',userId:1,slug:'core-concepts',percent:80});await req(2,{action:'reading',userId:1,slug:'core-concepts',percent:15});
 assert.equal((await req(0,null)).reading[0].percent,80);assert.equal((await req(1,null)).reading[0].percent,45);
 await req(2,{action:'remove-reading',userId:1,slug:'core-concepts'});assert.deepEqual((await req(0,null)).reading,[]);
 await req(0,{action:'set',userId:1,checked:['ova1'],active:true});await req(2,{action:'disable',userId:1});assert.deepEqual((await req(0,null)).checked,[]);
 await req(0,{action:'reading',userId:1,slug:'core-concepts',percent:90},409);assert.equal((await req(1,null)).reading.length,1);
 db.exec('DELETE FROM users WHERE id=2');assert.equal(db.prepare('SELECT COUNT(*) n FROM member_progress WHERE user_id=2').get().n,0);await req(1,null,401);
});
test('account state is never persisted locally and stale account response is ignored',async t=>{
 const storage=new Map([['oregairu:watch-progress:v1',JSON.stringify(['s1-1'])]]);const win=new EventTarget(),doc=new EventTarget();doc.hidden=false;
 globalThis.window=win;globalThis.document=doc;globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const waiting=[];globalThis.fetch=(u,opts)=>new Promise(resolve=>waiting.push({resolve,opts}));
 t.after(()=>{delete globalThis.window;delete globalThis.document;delete globalThis.localStorage});
 const m=await import('../src/scripts/progress-sync.ts');
 const init=m.refreshProgress(); // initial request
 waiting.shift().resolve(Response.json({userId:1,enabled:true,checked:['s3-1'],reading:[]}));await init;
 assert.deepEqual(m.getWatchProgress(),['s3-1']); // init triggers independent GET
 win.dispatchEvent(new Event('oregairu:auth'));
 assert.deepEqual(m.getWatchProgress(),[]);
 waiting.shift().resolve(Response.json({userId:1,enabled:true,checked:['s3-1'],reading:[]}));
 waiting.shift().resolve(Response.json({userId:2,enabled:true,checked:['s2-1'],reading:[]}));
 await m.refreshProgress();assert.deepEqual(m.getWatchProgress(),['s2-1']);assert.deepEqual(JSON.parse(storage.get('oregairu:watch-progress:v1')),['s1-1']);
});
