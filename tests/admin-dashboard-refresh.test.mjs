import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sha256} from '../functions/api/_lib.js';
import {onRequestGet as overview} from '../functions/api/admin/overview.js';

const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const turn=()=>new Promise(setImmediate);
const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
const admin={id:1,role:'admin',nickname:'测试站长'};
const rowA={id:10},rowB={id:11};
const snapshot=(rows=[rowA,rowB],viewerId=1)=>({viewerId,stats:{comments:rows.length},recentComments:rows,recentUsers:[],topLiked:[],articles:[]});
const panelSource=()=>readFileSync('src/components/AdminPanel.svelte','utf8');

function panel(){
 const reads=[],deletes=[];let changed=0,identity=admin;
 const ctx={
  onMount:()=>{},confirm:()=>true,sharedRead:async()=>({user:identity}),publishActivityChange:()=>changed++,
  fetch:async(path,options)=>{
   if(path==='/api/admin/overview'){const d=deferred();reads.push(d);return d.promise}
   if(path==='/api/comments'&&options.method==='DELETE'){const d=deferred();deletes.push({...d,body:JSON.parse(options.body)});return d.promise}
   return response({});
  }
 };
 // Exercise the actual component's lifecycle logic with deterministic deferred
 // responses, independent of browser timing and without a real administrator.
 const script=panelSource().split('<script>')[1].split(' $: cards=')[0].replace(/^\s*import[^\n]*$/gm,'').replace(/^\s*export let /gm,' let ');
 runInNewContext(script+'\n globalThis.panel={load,delComment,adoptUser,get data(){return data},get pending(){return pendingComments},get mutationMsg(){return mutationMsg},get user(){return user}};',ctx);
 return {...ctx.panel, state:ctx.panel,reads,deletes,get changed(){return changed},setIdentity(v){identity=v}};
}
async function initial(p){
 const pending=p.load({skipCorrespondence:true});await turn();
 assert.equal(p.reads.length,1);p.reads[0].resolve(response(snapshot()));await pending;
 assert.equal(p.state.data.recentComments.length,2);
}

test('admin delete removes the confirmed row and count before revalidation; stale snapshots never revive it',async()=>{
 const p=panel();await initial(p);
 const old=p.load({skipCorrespondence:true});await turn();
 const mutation=p.delComment(rowA);await turn();
 assert.equal(p.state.pending.has(rowA.id),true);assert.equal(p.deletes.length,1);
 assert.deepEqual(p.deletes[0].body,{id:rowA.id,userId:admin.id});
 await p.delComment(rowA);assert.equal(p.deletes.length,1);
 p.deletes[0].resolve(response({ok:true}));await mutation;
 assert.equal(p.state.data.recentComments.map(c=>c.id).join(','),'11');
 assert.equal(p.state.data.stats.comments,1);assert.equal(p.changed,1);
 await turn();assert.equal(p.reads.length,3);
 p.reads[1].resolve(response(snapshot()));await old;
 p.reads[2].resolve(response(snapshot()));await turn();
 assert.equal(p.state.data.recentComments.map(c=>c.id).join(','),'11');
 assert.equal(p.state.data.stats.comments,1);
 const fail=p.delComment(rowB);await turn();p.deletes[1].resolve(response({error:'busy'},500));await fail;
 assert.match(p.state.mutationMsg,/删除失败/);assert.equal(p.state.pending.has(rowB.id),false);
 assert.equal(p.state.data.stats.comments,1);assert.equal(p.changed,1);
});

test('dashboard keeps authorized data on transient refresh failure, but clears it on identity mismatch or access denial',async()=>{
 const p=panel();await initial(p);
 const retry=p.load({skipCorrespondence:true});await turn();p.reads[1].resolve(response({error:'retry'},503));await retry;
 assert.equal(p.state.data.recentComments.length,2);
 const mismatch=p.load({skipCorrespondence:true});await turn();p.reads[2].resolve(response(snapshot([rowB],2)));await mismatch;
 assert.equal(p.state.data,null);assert.equal(p.state.user,null);
 const restore=p.load({skipCorrespondence:true});await turn();p.reads[3].resolve(response(snapshot()));await restore;
 const denied=p.load({skipCorrespondence:true});await turn();p.reads[4].resolve(response({error:'仅管理员'},403));await denied;
 assert.equal(p.state.data,null);assert.equal(p.state.user,null);
});

test('late confirmed deletion cannot mutate a different administrator dashboard',async()=>{
 const p=panel();await initial(p);const mutation=p.delComment(rowA);await turn();
 p.setIdentity({id:2,role:'admin'});p.adoptUser({id:2,role:'admin'});
 const newLoad=p.load({skipCorrespondence:true});await turn();p.reads[1].resolve(response(snapshot([rowA],2)));await newLoad;
 p.deletes[0].resolve(response({ok:true}));await mutation;
 assert.equal(p.state.user.id,2);assert.equal(p.state.data.stats.comments,1);assert.equal(p.state.data.recentComments[0].id,rowA.id);
 assert.equal(p.changed,0);assert.equal(p.state.pending.size,0);
});

async function dbFixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const name of ['0001_init.sql','0005_member_profiles.sql'])db.exec(readFileSync('migrations/'+name,'utf8'));
 const calls=[];
 const DB={prepare(sql){let params=[];return {bind(...v){params=v;return this},async first(){calls.push('first');return db.prepare(sql).get(...params)||null},async all(){calls.push('all');return this.execute()},execute(){return {success:true,results:db.prepare(sql).all(...params)}}}},async batch(stmts){calls.push('batch');db.exec('BEGIN');try{const result=stmts.map(s=>s.execute());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}};
 for(const [id,role] of [[1,'admin'],[2,'user']]){
  db.prepare('INSERT INTO users(id,email,password_hash,name,role,email_verified) VALUES(?,?,?,?,?,1)').run(id,'test'+id+'@example.invalid','fixture','测试用户'+id,role);
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,datetime('now','+1 day'))").run(await sha256(String(id).repeat(64)),id);
 }
 db.exec("INSERT INTO member_profiles(user_id,avatar_key) VALUES(2,'yui'); INSERT INTO comments(user_id,target_type,target_id,body,status) VALUES(2,'post','season-1','visible','visible'),(2,'post','season-1','hidden','deleted'); INSERT INTO likes(post_slug,user_id) VALUES('season-1',2)");
 const request=async(id)=>{const r=await overview({env:{DB},request:new Request('https://preview.oregairu.top/api/admin/overview',{headers:{...(id?{cookie:'session='+String(id).repeat(64)}:{})}})});assert.match(r.headers.get('cache-control'),/no-store/);return {status:r.status,body:await r.json()}};
 return {db,calls,request};
}

test('admin overview uses one query batch and one profile lookup; handles legacy avatars, fails closed on missing stats',async t=>{
 const {db,calls,request}=await dbFixture(t);
 const first=await request(1);
 assert.equal(first.status,200);assert.equal(first.body.viewerId,1);
 assert.deepEqual(first.body.stats,{users:2,articles:0,drafts:0,comments:1,likes:1,favorites:0});
 assert.equal(first.body.recentComments.length,1);assert.equal(first.body.recentComments[0].avatarKey,'yui');
 assert.deepEqual(calls,['first','first','batch','all']);
 db.exec("INSERT INTO favorites(user_id,target_type,target_id) VALUES(2,'post','season-1'),(2,'quote','q0001'),(1,'post','season-1')");
 const rank=await request(1);assert.deepEqual(rank.body.topFavorites,[{target_type:'post',slug:'season-1',n:2},{target_type:'quote',slug:'q0001',n:1}]);
 calls.length=0;assert.equal((await request(2)).status,403);assert.deepEqual(calls,['first']);
 db.exec('DROP TABLE member_profiles');calls.length=0;
 const legacy=await request(1);assert.equal(legacy.status,200);assert.equal(legacy.body.recentComments[0].avatarKey,'club');
 assert.deepEqual(calls,['first','first','batch','all']);
 db.exec('DROP TABLE likes');const failed=await request(1);assert.equal(failed.status,503);assert.equal('stats' in failed.body,false);
});
