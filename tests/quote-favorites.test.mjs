import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {ALL_QUOTE_IDS,validQuoteId} from '../functions/api/_quote-ids.js';
import * as favorite from '../functions/api/quote-favorites.js';
import {onRequestGet as activity} from '../functions/api/my-activity.js';
import {onRequestPost as react} from '../functions/api/react.js';
import {sha256} from '../functions/api/_lib.js';
import {provenanceLabel,sourceLink} from '../src/scripts/quote-provenance.ts';
const base='https://oregairu.top';
async function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../migrations/0001_init.sql',import.meta.url),'utf8'));
 for(let id=1;id<=2;id++){
  db.prepare("INSERT INTO users(id,email,password_hash,name) VALUES(?,?,?,?)").run(id,'account'+id+'@example.invalid','unused','user'+id);
  const token=String(id).repeat(64);
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,datetime('now','+1 day'))").run(await sha256(token),id);
 }
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)||null},async all(){return{results:db.prepare(sql).all(...vals)}},execute(){return /^\s*SELECT/i.test(sql)?{results:db.prepare(sql).all(...vals)}:{meta:{changes:db.prepare(sql).run(...vals).changes}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const result=stmts.map(s=>s.execute());db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}};
 return {db,env:{DB}};
}
async function call(handler,env,method='GET',body,user=1,expected=200,origin=base){
 const headers={'content-type':'application/json',origin};
 if(user)headers.cookie='session='+String(user).repeat(64);
 const request=new Request(base+'/api/quote-favorites',{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const response=await handler({request,env});
 assert.equal(response.status,expected);assert.match(response.headers.get('cache-control'),/no-store/);
 return response.json();
}
test('ID manifest exactly covers current source files, rejects fabricated and post IDs',()=>{
 const source=readdirSync(new URL('../src/content/quotes/',import.meta.url)).filter(x=>x.endsWith('.md')).map(x=>x.slice(0,-3)).sort();
 assert.deepEqual([...ALL_QUOTE_IDS].sort(),source);
 for(const id of ['q9999','article:abc','f0000.md','__proto__','',null,1])assert.equal(validQuoteId(id),false);
 assert.ok(source.every(validQuoteId));
});
test('guest, CSRF, account changes and nonexistent quote IDs are rejected',async t=>{
 const {db,env}=await fixture();t.after(()=>db.close());
 const id=ALL_QUOTE_IDS[0],body={id,active:true,userId:1};
 await call(favorite.onRequestGet,env,'GET',undefined,0,401);
 await call(favorite.onRequestPost,env,'POST',body,0,401);
 await call(favorite.onRequestPost,env,'POST',body,1,403,'https://other.invalid');
 await call(favorite.onRequestPost,env,'POST',body,2,409);
 await call(favorite.onRequestPost,env,'POST',{...body,id:'q9999'},1,404);
 await call(favorite.onRequestPost,env,'POST',{...body,active:'true'},1,400);
 assert.equal(db.prepare("SELECT count(*) n FROM favorites").get().n,0);
});
test('cloud favorite is private to an account, idempotent, survives reload, and never modifies post favorites',async t=>{
 const {db,env}=await fixture();t.after(()=>db.close());
 const id=ALL_QUOTE_IDS[0],body={id,active:true,userId:1};
 const write=()=>call(favorite.onRequestPost,env,'POST',body);
 await Promise.all([write(),write()]);
 await call(favorite.onRequestPost,env,'POST',body);
 assert.deepEqual((await call(favorite.onRequestGet,env)).ids,[id]);
 assert.deepEqual((await call(favorite.onRequestGet,env,'GET',undefined,2)).ids,[]);
 await call(react,env,'POST',{slug:id,type:'favorite'},1,404);
 // A pre-fix orphaned post favorite must remain isolated, not be deleted or linked.
 db.prepare("INSERT INTO favorites(user_id,target_type,target_id) VALUES(1,'post',?)").run(id);
 const a=await call(activity,env);
 assert.deepEqual(a.quoteFavorites,[id]);assert.equal(a.favorites[0].slug,id);assert.equal(a.favorites[0].available,false);assert.equal(a.favorites[0].href,null);
 await call(favorite.onRequestPost,env,'POST',{...body,active:false});
 await call(favorite.onRequestPost,env,'POST',{...body,active:false});
 assert.deepEqual((await call(favorite.onRequestGet,env)).ids,[]);
 assert.equal((await call(activity,env)).favorites[0].slug,id);
 assert.equal(db.prepare("SELECT count(*) n FROM favorites WHERE target_type='quote'").get().n,0);
});
test('missing or unverifiable metadata stays pending; only HTTPS evidence links render',()=>{
 assert.equal(provenanceLabel(undefined),'出处待核');
 assert.equal(provenanceLabel({status:'duplicate'}),'重复条目');
 assert.equal(sourceLink({sourceUrl:'javascript:alert(1)'}),'');
 assert.equal(sourceLink({sourceUrl:'https://example.invalid/source'}),'https://example.invalid/source');
});

test('source status filtering and counts use status, never legacy curation',async()=>{
 const {provenanceStatus,provenanceFilter,countProvenance}=await import('../src/scripts/quote-provenance.ts');
 const entries=[{featured:true},{provenance:{status:'verified'}},{provenance:{status:'duplicate'}},{provenance:{status:'paraphrase'}},{featured:true,provenance:{status:'unknown'}}];
 assert.deepEqual(countProvenance(entries),{verified:1,edition:0,pending:2,duplicate:1,paraphrase:1});
 assert.equal(provenanceFilter('verified'),'verified');
 assert.equal(provenanceFilter('garbage'),'all');
 assert.equal(provenanceStatus(entries[0].provenance),'pending');
});

test('legacy duplicate favorites resolve to one canonical quote, archived favorites can only be removed',async t=>{
 const {db,env}=await fixture();t.after(()=>db.close());
 const insert=db.prepare("INSERT INTO favorites(user_id,target_type,target_id) VALUES(1,'quote',?)");
 insert.run('q0002');insert.run('f0007');insert.run('q0040');
 const saved=(await call(favorite.onRequestGet,env)).ids;
 assert.deepEqual(new Set(saved),new Set(['f0007','q0040']));
 await call(favorite.onRequestPost,env,'POST',{id:'q0040',active:true,userId:1},1,404);
 await call(favorite.onRequestPost,env,'POST',{id:'f0007',active:false,userId:1});
 assert.deepEqual((await call(favorite.onRequestGet,env)).ids,['q0040']);
 await call(favorite.onRequestPost,env,'POST',{id:'q0040',active:false,userId:1});
 assert.deepEqual((await call(favorite.onRequestGet,env)).ids,[]);
});
