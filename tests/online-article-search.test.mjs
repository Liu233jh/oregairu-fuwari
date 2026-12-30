import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet} from '../functions/api/search-articles.js';
import {searchOnlineArticles} from '../src/scripts/online-article-search.ts';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync('migrations/0001_init.sql','utf8'));
 let calls=0;
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);return{bind(...args){return this.args=args,this},async all(){calls++;return{results:stmt.all(...this.args)}}}}}};
 const insert=db.prepare('INSERT INTO articles(slug,title,description,content,tags,status,created_at) VALUES(?,?,?,?,?,?,?)');
 function add(slug,title,description,content,tags,status='published',time=100){
  insert.run(slug,title,description,content,tags,status,time);
 }
 async function search(q){
  const r=await onRequestGet({env,request:new Request('https://example.invalid/api/search-articles?q='+encodeURIComponent(q))});
  assert.match(r.headers.get('cache-control'),/no-store/);
  return {status:r.status,body:await r.json()};
 }
 return {db,env,add,search,calls:()=>calls};
}
test('search matches title, summary, tag, CJK body and multiple words; ranks title first',async t=>{
 const {add,search,calls}=fixture(t);
 add('body','闲谈','','前文'.repeat(50)+'雪乃看窗外，阳光明媚'+'后文'.repeat(100),'');
 add('tag','话题','','正文','雪乃');
 add('title','雪乃的一天','','正文','');
 add('summary','文章','雪乃简介','正文','');
 add('draft','雪乃秘密','雪乃','雪乃私有','雪乃','draft');
 add('hidden','雪乃历史','雪乃','撤回','雪乃','unpublished');
 const out=await search('雪乃');
 assert.equal(out.status,200,JSON.stringify(out));
 assert.equal(calls(),1);
 assert.deepEqual(out.body.items.map(x=>x.slug),['title','summary','tag','body']);
 assert.deepEqual(Object.keys(out.body.items[0]).sort(),['excerpt','slug','title']);
 const item=out.body.items.find(x=>x.slug==='body');
 assert.match(item.excerpt,/雪乃/);assert.ok(item.excerpt.length<=182);
 assert.deepEqual((await search('雪乃 阳光')).body.items.map(x=>x.slug),['body']);
 assert.deepEqual((await search('雪乃 阳光 不存在')).body.items,[]);
});
test('publication/unpublication/deletion immediate, no draft bypass via query and handles legacy null fields',async t=>{
 const {db,add,search,calls}=fixture(t);
 add('story','a','','keyword content','', 'draft');
 assert.deepEqual((await search('KEYWORD')).body.items,[]);
 db.prepare("UPDATE articles SET status='published' WHERE slug='story'").run();
 assert.equal((await search('KEYWORD')).body.items[0].slug,'story');
 db.prepare("UPDATE articles SET status='draft' WHERE slug='story'").run();
 assert.deepEqual((await search('keyword')).body.items,[]);
 db.prepare("UPDATE articles SET status='published',content='replacement' WHERE slug='story'").run();
 assert.deepEqual((await search('keyword')).body.items,[]);
 assert.equal((await search('replacement')).body.items[0].slug,'story');
 db.prepare("DELETE FROM articles WHERE slug='story'").run();
 assert.deepEqual((await search('replacement')).body.items,[]);
 db.exec("INSERT INTO articles(slug,title,description,content,tags,status) VALUES('legacy','旧文',NULL,'旧文可搜',NULL,'published')");
 assert.equal((await search('可搜')).body.items[0].slug,'legacy');
 assert.deepEqual((await search("x' OR 1=1 --")).body.items,[]);
 const before=calls();
 assert.deepEqual((await search('  ')).body.items,[]);
 assert.equal((await search('a'.repeat(121))).status,400);
 assert.equal(calls(),before,'empty/oversize input must not query D1');
});
test('literal wildcard symbols, bounded results and older published articles beyond list cap',async t=>{
 const {add,search}=fixture(t);
 add('old','最早文章','','唯一词 太古','', 'published',1);
 add('symbol','符号','','literal 100% and _','');
 for(let i=0;i<120;i++)add('new-'+i,'近期文章','','普通太古','', 'published',100+i);
 assert.deepEqual((await search('%')).body.items.map(x=>x.slug),['symbol']);
 assert.deepEqual((await search('_')).body.items.map(x=>x.slug),['symbol']);
 assert.equal((await search('唯一词')).body.items[0].slug,'old');
 assert.equal((await search('太古')).body.items.length,8);
});
test('API errors return 503 without database details',async ()=>{
 const response=await onRequestGet({request:new Request('https://example.invalid/api/search-articles?q=test'),env:{DB:{prepare(){throw new Error('secret database detail')}}}});
 assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/secret database detail/);
});
test('browser helper sends no auth nor cache, escapes HTML, uses canonical online link',async t=>{
 const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original});
 const controller=new AbortController();
 globalThis.fetch=async (url,opts)=>{
  assert.equal(url,'/api/search-articles?q=%E9%9B%AA%26%E4%B9%83');
  assert.equal(opts.signal,controller.signal);assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'omit');
  return Response.json({items:[{slug:'雪乃 & 文',title:'<img src=x>',excerpt:'<script>bad</script> & test'}]});
 };
 const rows=await searchOnlineArticles('雪&乃',controller.signal,x=>x);
 assert.equal(rows[0].source,'online');
 assert.equal(rows[0].url,'/articles/?slug=%E9%9B%AA%E4%B9%83%20%26%20%E6%96%87');
 assert.equal(rows[0].excerpt,'&lt;script&gt;bad&lt;/script&gt; &amp; test');
 globalThis.fetch=async()=>new Response('error',{status:503});
 await assert.rejects(searchOnlineArticles('x',controller.signal,x=>x),/unavailable/);
});
