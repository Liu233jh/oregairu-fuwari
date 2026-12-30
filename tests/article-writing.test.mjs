import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {sha256} from '../functions/api/_lib.js';
import * as posts from '../functions/api/admin/posts.js';
import * as drafts from '../functions/api/admin/writing-drafts.js';
import * as history from '../functions/api/admin/article-versions.js';
import * as publicArticles from '../functions/api/articles.js';
import {renderOnlineMarkdown} from '../src/scripts/online-markdown.ts';

const origin='https://preview.oregairu.top';
const owner='owner@example.invalid',other='second@example.invalid';
const aid='a'.repeat(32),bid='b'.repeat(32);
const migration=file=>readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8');
const migrationName='0010_article_writing.sql';
async function fixture(t,{legacyArticle=false}={}){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');t.after(()=>db.close());
 for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')&&x!==migrationName).sort())db.exec(migration(file));
 if(legacyArticle)db.exec("INSERT INTO articles(slug,title,description,content,tags,status,created_at) VALUES('legacy','原始标题',NULL,'原文一行','tag','published',123)");
 const original=legacyArticle?db.prepare('SELECT * FROM articles WHERE slug=\'legacy\'').get():null;
 db.exec(migration(migrationName));db.exec(migration(migrationName));
 const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return {results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return {meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const cookies={},env={DB,ADMIN_EMAIL:owner+','+other,CODE_PEPPER:'fixture-only'};
 for(const [name,email,id] of [['owner',owner,1],['other',other,2],['member','member@example.invalid',3],['unverified','bad@example.invalid',4]]){
  db.prepare('INSERT INTO users(id,email,password_hash,name,email_verified) VALUES(?,?,?,?,?)').run(id,email,'unused',name,id===4?0:1);
  const token=String(id).repeat(64);cookies[name]='session='+token;
  db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").run(await sha256(token),id,'2099-01-01 00:00:00');
 }
 const token2='5'.repeat(64);cookies.owner2='session='+token2;
 db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").run(await sha256(token2),1,'2099-01-01 00:00:00');
 return {db,DB,cookies,env,original};
}
async function call(f,handler,path,method='GET',body,name='owner',expect=200,headers={}){
 const request=new Request(origin+path,{method,headers:{origin,'content-type':'application/json',...(f.cookies[name]?{cookie:f.cookies[name]}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const r=await handler({request,env:f.env}),d=await r.json();
 assert.equal(r.status,expect,JSON.stringify(d));
 assert.match(r.headers.get('cache-control'),/no-store/);
 return d;
}
const getPosts=(f,name='owner',expect=200)=>call(f,posts.onRequestGet,'/api/admin/posts','GET',undefined,name,expect);
const create=(f,fields={},name='owner',expect=200)=>call(f,posts.onRequestPost,'/api/admin/posts','POST',{expectedUserId:name==='other'?2:1,slug:'example',title:'文章',content:'**首版**',status:'draft',...fields},name,expect);
const edit=(f,base,fields={},name='owner',expect=200)=>create(f,{slug:base.slug,originalSlug:base.slug,expectedArticleId:base.id,expectedRevision:base.revision,...fields},name,expect);
const saveDraft=(f,id=aid,expectedDraftRevision=0,fields={},name='owner',expect=200)=>call(f,drafts.onRequestPost,'/api/admin/writing-drafts','POST',{expectedUserId:name==='other'?2:1,id,expectedDraftRevision,slug:'',title:'',content:'',description:'',tags:'',...fields},name,expect);
const draftGet=(f,id='',name='owner',expect=200)=>call(f,drafts.onRequestGet,'/api/admin/writing-drafts'+(id?'?id='+id:''),'GET',undefined,name,expect);
const vlist=(f,article,name='owner',expect=200)=>call(f,history.onRequestGet,'/api/admin/article-versions?articleId='+article.id,'GET',undefined,name,expect);
const vget=(f,article,revision,name='owner',expect=200)=>call(f,history.onRequestGet,'/api/admin/article-versions?articleId='+article.id+'&revision='+revision,'GET',undefined,name,expect);
const publicGet=(f,slug,expect=200)=>call(f,publicArticles.onRequestGet,'/api/articles?slug='+slug,'GET',undefined,'guest',expect);
const remove=(f,article,name='owner',expect=200)=>call(f,posts.onRequestDelete,'/api/admin/posts','DELETE',{expectedUserId:name==='other'?2:1,slug:article.slug,expectedArticleId:article.id,expectedRevision:article.revision},name,expect);

test('additive/idempotent migration captures existing article baseline exactly without changing source row',async t=>{
 const f=await fixture(t,{legacyArticle:true});
 assert.deepEqual(f.db.prepare("SELECT * FROM articles WHERE slug='legacy'").get(),f.original);
 const a=(await getPosts(f)).articles[0];assert.equal(a.revision,1);
 const v=await vget(f,a,1);assert.equal(v.version.source,'baseline');assert.equal(v.version.content,f.original.content);assert.equal(v.version.description,null);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM article_versions').get().n,1);
});
test('private autosave accepts incomplete draft and never creates or changes article; recover and CAS across sessions',async t=>{
 const f=await fixture(t);
 const first=await saveDraft(f,aid,0,{content:'半句话，还没标题'});
 assert.equal(first.revision,1);assert.equal(f.db.prepare('SELECT COUNT(*) n FROM articles').get().n,0);
 const list=await draftGet(f);assert.equal(list.drafts.length,1);assert.ok(!('content' in list.drafts[0]));
 const recovered=await draftGet(f,aid,'owner2');assert.equal(recovered.draft.content,'半句话，还没标题');
 const next=await saveDraft(f,aid,1,{title:'新标题',content:'新正文'},'owner2');assert.equal(next.revision,2);
 assert.equal((await saveDraft(f,aid,1,{title:'旧设备的文字'},'owner',409)).reason,'workspace_conflict');
 assert.equal((await draftGet(f,aid)).draft.content,'新正文');
 assert.equal((await saveDraft(f,bid,0,{title:'独立副本',content:'未同步文字'})).revision,1);
 assert.equal((await draftGet(f)).drafts.length,2);
 const wrong=await draftGet(f,aid,'other',404);
 assert.equal((await draftGet(f,'','other')).drafts.length,0);assert.ok(!JSON.stringify(wrong).includes('新正文'));
 await saveDraft(f,aid,2,{content:'未经许可'},'other',409);
 const deleted=await call(f,drafts.onRequestDelete,'/api/admin/writing-drafts','DELETE',{expectedUserId:2,id:aid,expectedDraftRevision:2},'other',409);
 assert.equal(deleted.reason,'workspace_conflict');
 assert.equal((await draftGet(f,aid)).draft.revision,2);
 await call(f,drafts.onRequestDelete,'/api/admin/writing-drafts','DELETE',{expectedUserId:1,id:aid,expectedDraftRevision:1},'owner',409);
 await call(f,drafts.onRequestDelete,'/api/admin/writing-drafts','DELETE',{expectedUserId:1,id:aid,expectedDraftRevision:2},'owner');
 await draftGet(f,aid,'owner',404);
});
test('manual draft/publish version history, cross-device optimistic concurrency, recovery does not change published article',async t=>{
 const f=await fixture(t),a=await create(f);
 assert.equal(a.revision,1);await publicGet(f,a.slug,404);
 const published=await edit(f,a,{status:'published',content:'公开首版\n\n## 标题'});assert.equal(published.revision,2);
 assert.equal((await publicGet(f,a.slug)).article.content,'公开首版\n\n## 标题');
 const base={slug:a.slug,baseArticleId:a.id,baseArticleRevision:published.revision,baseSlug:a.slug};
 await saveDraft(f,aid,0,{...base,title:'正在编辑',content:'未公开的私密修改'});
 assert.equal((await publicGet(f,a.slug)).article.title,'文章');
 assert.equal((await vlist(f,a)).versions.length,2);
 const next=await edit(f,published,{status:'published',content:'另一个设备已发布'},'owner2');
 assert.equal(next.revision,3);
 assert.equal((await edit(f,published,{status:'published',content:'旧设备不能覆盖'},'owner',409)).reason,'article_conflict');
 assert.equal((await publicGet(f,a.slug)).article.content,'另一个设备已发布');
 const old=await vget(f,a,1);assert.equal(old.version.content,'**首版**');assert.equal(old.version.status,'draft');
 // Restore is deliberate: history reading cannot write. Saving that snapshot
 // explicitly against the fresh current version creates a separate version.
 const restored=await edit(f,next,{title:old.version.title,content:old.version.content,status:'published'});
 assert.equal(restored.revision,4);assert.equal((await publicGet(f,a.slug)).article.content,'**首版**');
 assert.equal((await vget(f,a,3)).version.content,'另一个设备已发布');
 assert.equal((await draftGet(f,aid)).draft.content,'未公开的私密修改');
 await edit(f,restored,{content:'**首版**',status:'published'});assert.equal((await vlist(f,a)).versions.length,4);
 await remove(f,next,'owner',409);
 await remove(f,restored);
 await publicGet(f,a.slug,404);assert.equal(f.db.prepare('SELECT COUNT(*) n FROM article_versions').get().n,0);
 assert.equal((await draftGet(f,aid)).draft.content,'未公开的私密修改');
 const recreated=await create(f,{status:'published',content:'同链接新文章'});
 assert.notEqual(recreated.id,a.id);
 await edit(f,restored,{status:'published',content:'旧稿不能覆盖重建文章'},'owner',409);
 assert.equal((await publicGet(f,a.slug)).article.content,'同链接新文章');
});
test('MFA pending, ordinary/guest, CSRF and expected identity cannot read or mutate writing data; revoked between auth and write is denied',async t=>{
 const f=await fixture(t);
 await getPosts(f,'guest',403);await getPosts(f,'member',403);
 await draftGet(f,'','member',403);await saveDraft(f,aid,0,{},'member',403);
 await call(f,drafts.onRequestPost,'/api/admin/writing-drafts','POST',{expectedUserId:1,id:aid,expectedDraftRevision:0},'owner',403,{origin:'https://other.invalid'});
 await call(f,posts.onRequestPost,'/api/admin/posts','POST',{expectedUserId:2,title:'bad',content:'bad',status:'draft'},'owner',409);
 f.db.prepare("INSERT INTO admin_mfa(user_id,version,encrypted_secret,recovery_hashes,enrolled_at) VALUES(1,'version','opaque','[]',1)").run();
 const hash=await sha256('1'.repeat(64));
 f.db.prepare("INSERT INTO auth_session_devices(session_id,method,label,authenticated_at,mfa_version,mfa_until) VALUES(?,'email','test',1,'version',?)").run(hash,Math.floor(Date.now()/1000)+60);
 const a=await create(f);await saveDraft(f,aid,0);
 await getPosts(f,'owner2',403);await draftGet(f,aid,'owner2',403);await vlist(f,a,'owner2',403);await vget(f,a,1,'member',403);
 const original=f.DB.batch;
 f.DB.batch=async stmts=>{f.db.prepare('UPDATE auth_session_devices SET mfa_until=0 WHERE session_id=?').run(hash);return original.call(f.DB,stmts)};
 await edit(f,a,{content:'stale MFA'},'owner',403);
 assert.equal(f.db.prepare('SELECT content FROM articles').get().content,'**首版**');
});
test('validation, bounded recovery quota, version history cap and explicit migration/security failure',async t=>{
 const f=await fixture(t);
 for(const bad of [{title:'a'.repeat(201)},{content:'a'.repeat(100001)},{id:'invalid'},{expectedDraftRevision:-1},{baseArticleId:1},{baseArticleId:1,baseArticleRevision:1,baseSlug:'other',slug:'wrong'}])await saveDraft(f,aid,0,bad,'owner',400);
 const a=await create(f);
 await call(f,posts.onRequestPost,'/api/admin/posts','POST',{expectedUserId:1,originalSlug:a.slug,slug:a.slug,title:'legacy stale',content:'no version',status:'published'},'owner',409);
 await call(f,posts.onRequestDelete,'/api/admin/posts','DELETE',{expectedUserId:1,slug:a.slug},'owner',409);
 for(let i=0;i<30;i++)await saveDraft(f,i.toString(16).padStart(32,'0'),0,{content:'partial '+i});
 assert.equal((await saveDraft(f,aid,0,{title:'overflow'},'owner',409)).reason,'workspace_limit');
 let head=a;
 for(let i=0;i<55;i++)head=await edit(f,head,{content:'version '+i});
 const rows=(await vlist(f,a)).versions;
 assert.equal(rows.length,50);assert.equal(rows[0].revision,56);assert.equal(rows.at(-1).revision,7);
 await vget(f,a,1,'owner',404);
 f.db.exec('DROP TABLE auth_session_devices');
 await getPosts(f,'owner',403);
});
test('failed history or audit write rolls back article, broken trigger cannot commit inconsistent row',async t=>{
 const f=await fixture(t),a=await create(f);
 f.db.exec("CREATE TRIGGER simulate_version_failure BEFORE INSERT ON article_versions BEGIN SELECT RAISE(ABORT,'simulated'); END;");
 await edit(f,a,{content:'should rollback'},'owner',503);
 assert.equal(f.db.prepare('SELECT content FROM articles').get().content,'**首版**');
 assert.equal((await vlist(f,a)).versions.length,1);
 f.db.exec('DROP TRIGGER simulate_version_failure');
 f.db.exec("CREATE TRIGGER fail_article_audit BEFORE INSERT ON admin_security_audit BEGIN SELECT RAISE(ABORT,'simulated audit'); END;");
 await edit(f,a,{content:'audit failed'},'owner',503);
 assert.equal((await vlist(f,a)).versions.length,1);
 f.db.exec('DROP TRIGGER fail_article_audit');
 f.db.exec('DROP TRIGGER article_version_update');
 await edit(f,a,{content:'missing trigger'},'owner',503);
 assert.equal(f.db.prepare('SELECT content FROM articles').get().content,'**首版**');
});
test('shared Markdown renderer keeps old heading anchors, formats writing, and blocks active or tracking content',()=>{
 const markdown='首段\n\n# 标题\n第一行\n第二行\n\n普通段\n\n### 子节\n\n## 标题\n\n**加粗** _斜体_\n\n- 列表\n\n> 引用\n\n|A|B|\n|-|-|\n|1|2|\n\n```js\n<script>bad()</script>\n```\n\n<script>bad()</script>\n\n[x](javascript:alert(1))\n\n![追踪](https://evil.invalid/pixel.png)\n\n![本地](/avatars/club.webp)';
 const html=renderOnlineMarkdown(markdown);
 for(const id of ['online-section-2','online-section-4','online-section-5'])assert.match(html,new RegExp('id="'+id+'"'));
 for(const tag of ['strong','em','ul','blockquote','table','pre'])assert.match(html,new RegExp('<'+tag));
 assert.match(html,/第一行<br>\s*第二行/);
 assert.doesNotMatch(html,/<script|href="javascript:|src="https:\/\/evil/);
 assert.match(html,/&lt;script&gt;bad\(\)&lt;\/script&gt;/);
 assert.match(html,/src="\/avatars\/club.webp"/);
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const source of [read('src/components/AdminEditor.svelte'),read('src/components/ArticleView.svelte')])assert.match(source,/<OnlineArticleBody|<svelte:component this=\{OnlineArticleBody\}/);
 const editor=read('src/components/AdminEditor.svelte');assert.doesNotMatch(editor,/localStorage|sessionStorage/);assert.match(editor,/beforeunload/);assert.match(editor,/expectedDraftRevision/);assert.match(editor,/expectedRevision/);
});
test('public article snapshots revalidate with 304; edit, publication and deletion invalidate prior ETags',async t=>{
 const f=await fixture(t),a=await create(f,{status:'published',content:'初版'});
 const endpoint=path=>async(tag)=>await publicArticles.onRequestGet({request:new Request(origin+path,{headers:tag?{'if-none-match':tag}:{}}),env:f.env});
 const detail=endpoint('/api/articles?slug='+a.slug),list=endpoint('/api/articles');
 const initial=await detail(),listInitial=await list();
 assert.equal(initial.status,200);assert.match(initial.headers.get('etag'),/^"[a-f0-9]{64}"$/);
 assert.equal((await detail(initial.headers.get('etag'))).status,304);
 assert.equal((await list(listInitial.headers.get('etag'))).status,304);
 const revision=(await listInitial.json()).revision;assert.match(revision,/^[a-f0-9]{64}$/);
 const unchanged=await endpoint('/api/articles?revision='+revision)();assert.deepEqual(await unchanged.json(),{unchanged:true,revision});
 const updated=await edit(f,a,{status:'published',title:'新题目',content:'新正文'});assert.equal((await detail(initial.headers.get('etag'))).status,200);
 assert.equal((await list(listInitial.headers.get('etag'))).status,200);
 await edit(f,updated,{status:'draft'});assert.equal((await detail(initial.headers.get('etag'))).status,404);
 const next=await create(f,{slug:'another',title:'新文章',status:'published'});
 assert.equal((await list(listInitial.headers.get('etag'))).status,200);
 await remove(f,next);assert.equal((await list()).status,200);
});
