import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet,onRequestPost} from '../functions/api/commissions.js';
import {sha256} from '../functions/api/_lib.js';

const base='https://preview.oregairu.top';
async function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const file of ['0001_init.sql','0002_auth_rate_limits.sql','0004_commissions.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 db.exec('PRAGMA foreign_keys=ON');
 // D1 counts trigger side effects in meta.changes; emulate total_changes, not SQLite changes().
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return {results:db.prepare(sql).all(...vals)}},execute(){const before=db.prepare('SELECT total_changes() n').get().n;const r=db.prepare(sql).run(...vals);const changes=db.prepare('SELECT total_changes() n').get().n-before;return {meta:{changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={DB,CODE_PEPPER:'commission-tests-only',ADMIN_EMAIL:'admin@example.invalid'};
 const cookies={};
 for(const [i,kind,emailVerified,role] of [[1,'alice',1,'user'],[2,'bob',1,'admin'],[3,'admin',1,'user'],[4,'unverified',0,'user'],[5,'expired',1,'user']]){
  db.prepare('INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES(?,?,?,?,?,?)').run(i,kind+'@example.invalid','!unused!',kind,role,emailVerified);
  const token=String(i).repeat(64);
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").run(await sha256(token),i,kind==='expired'?'2000-01-01 00:00:00':'2099-01-01 00:00:00');
  cookies[kind]='session='+token;
 }
 async function invoke(kind,params={},body,expect=200,headers={}){
  const search=new URLSearchParams(params), request=new Request(base+'/api/commissions?'+search,{
   method:body===undefined?'GET':'POST',
   headers:{'content-type':'application/json',origin:base,...(cookies[kind]?{cookie:cookies[kind]}:{}),...headers},
   ...(body===undefined?{}:{body:JSON.stringify({userId:{alice:1,bob:2,admin:3,unverified:4,expired:5}[kind],...body})})
  });
  const r=await (body===undefined?onRequestGet:onRequestPost)({request,env}),d=await r.json();
  assert.equal(r.status,expect,JSON.stringify(d));assert.match(r.headers.get('cache-control'),/no-store, private/);
  return d;
 }
 async function create(kind='alice',body='这是一封秘密来信。',category='suggestion',title='关于奉仕部的建议'){
  return (await invoke(kind,{}, {action:'create',category,title,body},201)).id;
 }
 return {db,env,cookies,invoke,create};
}

test('private commission deny anonymous/expired/unverified users and revoke stale database admin role',async t=>{
 const {invoke}=await fixture(t);
 for(const kind of ['guest','expired']){
  await invoke(kind,{summary:'1'},undefined,401);
  await invoke(kind,{},{action:'create',category:'help',title:'title',body:'body'},401);
 }
 await invoke('unverified',{summary:'1'},undefined,403);
 await invoke('unverified',{},{action:'create',category:'help',title:'title',body:'body'},403);
 // Bob has a stale DB admin role but ADMIN_EMAIL is the sole effective allowlist.
 await invoke('bob',{admin:'1'},undefined,403);
 await invoke('bob',{summary:'1',admin:'1'},undefined,403);
 await invoke('bob',{},{admin:true,action:'create',category:'help',title:'title',body:'body'},403);
});
test('only verified owner or explicit allowlisted admin can list / read / mutate; responses omit email and do not leak IDOR existence',async t=>{
 const {invoke,create,db}=await fixture(t);
 const id=await create('alice','secret <img src=x onerror=alert(1)>');
 const alice=await invoke('alice');assert.equal(alice.tickets.length,1);
 assert.equal(alice.tickets[0].id,id);assert.equal(alice.tickets[0].unread,false);
 assert.equal((await invoke('bob')).tickets.length,0);
 const missing=await invoke('bob',{id},undefined,404);
 assert.deepEqual(missing,await invoke('bob',{id:'f'.repeat(32)},undefined,404));
 for(const action of ['reply','withdraw','status','read'])await invoke('bob',{},{action,id,body:'stolen',status:'resolved',through:99},404);
 await invoke('guest',{id},undefined,401);
 // Admin mode must be explicit; the administrator's own inbox is isolated.
 assert.equal((await invoke('admin')).tickets.length,0);
 await invoke('admin',{id},undefined,404);
 const queue=await invoke('admin',{admin:'1'});assert.equal(queue.tickets[0].nickname,'alice');
 const detail=await invoke('admin',{admin:'1',id});
 assert.equal(detail.messages[0].body,'secret <img src=x onerror=alert(1)>');
 assert.doesNotMatch(JSON.stringify(detail),/@example\.invalid|user_id|password|email/i);
 assert.equal(db.prepare('SELECT count(*) n FROM commission_messages').get().n,1);
 assert.equal(db.prepare('SELECT count(*) n FROM comments').get().n,0);
});
test('full correspondence lifecycle, summaries and read marker race safety',async t=>{
 const {invoke,create}=await fixture(t);
 const id=await create();
 assert.deepEqual(await invoke('alice',{summary:'1'}),{total:1,pending:1,unread:0});
 assert.deepEqual(await invoke('admin',{summary:'1',admin:'1'}),{total:1,pending:1,unread:1});
 const incoming=await invoke('admin',{id,admin:'1'});assert.equal(incoming.ticket.unread,true);
 // Reading lists/details/summaries never changes the stored unread state.
 assert.equal((await invoke('admin',{id,admin:'1'})).ticket.unread,true);
 await invoke('admin',{},{action:'read',id,admin:true,through:incoming.ticket.lastIncoming});
 assert.equal((await invoke('admin',{summary:'1',admin:'1'})).unread,0);
 await invoke('admin',{},{action:'reply',id,admin:true,body:'第一条站长回复。'});
 const first=await invoke('alice',{id});assert.equal(first.ticket.status,'replied');assert.equal(first.ticket.unread,true);
 assert.deepEqual(await invoke('alice',{summary:'1'}),{total:1,pending:0,unread:1});
 await invoke('admin',{},{action:'reply',id,admin:true,body:'第二条站长回复。'});
 // A second reply arrives before Alice acknowledges the first.
 await invoke('alice',{},{action:'read',id,through:first.ticket.lastIncoming});
 const second=await invoke('alice',{id});assert.equal(second.ticket.unread,true);
 await invoke('alice',{},{action:'read',id,through:second.ticket.lastIncoming});
 assert.equal((await invoke('alice',{summary:'1'})).unread,0);
 await invoke('alice',{},{action:'withdraw',id},409);
 await invoke('alice',{},{action:'reply',id,body:'谢谢，补充一下。'});
 assert.equal((await invoke('alice',{id})).ticket.status,'pending');
 assert.equal((await invoke('admin',{summary:'1',admin:'1'})).unread,1);
 await invoke('alice',{},{action:'status',id,status:'spam'},403);
 await invoke('admin',{},{action:'status',id,admin:true,status:'resolved'});
 assert.equal((await invoke('alice',{id})).ticket.status,'resolved');
 await invoke('alice',{},{action:'reply',id,body:'必须先打开。'},409);
 await invoke('alice',{},{action:'status',id,status:'pending'});
 await invoke('admin',{},{action:'status',id,admin:true,status:'spam'});
 assert.equal((await invoke('alice',{id})).ticket.status,'spam');
 await invoke('alice',{},{action:'status',id,status:'pending'},409);
 await invoke('admin',{},{action:'status',id,admin:true,status:'pending'});
 await invoke('admin',{},{action:'reply',id,admin:true,body:'处理完成。'});
 await invoke('alice',{},{action:'status',id,status:'resolved'});
 assert.equal((await invoke('alice',{id})).ticket.status,'resolved');
});
test('only unprocessed owner can withdraw, irreversible, withdrawn record remains private',async t=>{
 const {invoke,create}=await fixture(t);const id=await create();
 await invoke('admin',{},{action:'withdraw',id,admin:true},403);
 await invoke('alice',{},{action:'withdraw',id});
 assert.equal((await invoke('alice',{id})).ticket.status,'withdrawn');
 await invoke('admin',{},{action:'reply',id,admin:true,body:'no'},409);
 await invoke('admin',{},{action:'status',id,admin:true,status:'pending'},409);
 await invoke('bob',{id},undefined,404);
 assert.equal((await invoke('admin',{admin:'1',status:'withdrawn'})).tickets.length,1);
});
test('validate CSRF, input length, status/page, rate limit successful requests',async t=>{
 const {invoke,create,db}=await fixture(t);
 const valid={action:'create',category:'other',title:'Hi',body:'text'};
 await invoke('alice',{},valid,403,{origin:'https://evil.invalid'});
 for(const [key,value] of [['category','bad'],['title',''],['title','a'.repeat(101)],['body',' '],['body','a'.repeat(4001)]]){
  const d=await invoke('alice',{},{...valid,[key]:value},400);assert.equal(d.field,key);
 }
 await invoke('alice',{}, {...valid,body:'x'.repeat(40000)},413);
 await invoke('alice',{},valid,413,{'content-length':'40000'});
 await invoke('alice',{page:'0'},undefined,400);
 await invoke('alice',{page:'501'},undefined,400);
 await invoke('alice',{page:'a'},undefined,400);
 await invoke('alice',{status:'unknown'},undefined,400);
 assert.equal(db.prepare('SELECT count(*) n FROM commissions').get().n,0);
 for(let i=0;i<20;i++)await create();
 await invoke('alice',{},valid,429);
 assert.equal(db.prepare('SELECT count(*) n FROM commissions').get().n,20);
});
test('ticket and message pagination are bounded with correct filters and no duplicates',async t=>{
 const {invoke,create,db}=await fixture(t);
 const ids=[];
 for(let i=0;i<20;i++)ids.push(await create('alice','body','other','letter '+i));
 for(let i=0;i<5;i++)ids.push(await create('bob','body','other','letter '+i));
 const a=await invoke('admin',{admin:'1',page:'1'});
 assert.equal(a.tickets.length,20);assert.equal(a.hasMore,true);
 const b=await invoke('admin',{admin:'1',page:'2'});
 assert.equal(b.tickets.length,5);assert.equal(b.hasMore,false);
 assert.equal(new Set([...a.tickets,...b.tickets].map(x=>x.id)).size,25);
 assert.equal((await invoke('alice')).tickets.length,20);
 const id=ids[0];
 for(let i=0;i<60;i++)db.prepare("INSERT INTO commission_messages(commission_id,sender_role,body) VALUES (?,'admin',?)").run(id,'reply '+i);
 const newest=await invoke('alice',{id});
 assert.equal(newest.messages.length,50);assert.ok(newest.nextBefore);
 const older=await invoke('alice',{id,before:String(newest.nextBefore)});
 assert.equal(older.messages.length,11);assert.equal(older.nextBefore,null);
 assert.equal(new Set([...older.messages,...newest.messages].map(m=>m.id)).size,61);
});
test('two-step creation rolls back on message insert failure',async t=>{
 const {invoke,db}=await fixture(t);
 db.exec("CREATE TRIGGER reject_test BEFORE INSERT ON commission_messages BEGIN SELECT RAISE(ABORT,'test failure'); END;");
 await invoke('alice',{},{action:'create',category:'other',title:'test',body:'abc'},503);
 assert.equal(db.prepare('SELECT count(*) n FROM commissions').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM commission_messages').get().n,0);
});

test('stale commission identity cannot create or acknowledge private correspondence under another session',async t=>{const {invoke,create,db}=await fixture(t);const id=await create();for(const data of [{action:'create',category:'help',title:'stale',body:'wrong account'},{action:'read',id,admin:true,through:99},{action:'reply',id,admin:true,body:'wrong actor'}]){const d=await invoke('admin',{},{...data,userId:1},409);assert.equal(d.reason,'identity_changed');}assert.equal(db.prepare('SELECT count(*) n FROM commissions').get().n,1);assert.equal(db.prepare('SELECT count(*) n FROM commission_messages').get().n,1);});
