// Test-only local HTTP server; uses the actual Pages Functions and an isolated
// in-memory SQLite database. Binds loopback only. Never accesses production.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256} from '../functions/api/_lib.js';
import * as posts from '../functions/api/admin/posts.js';
import * as drafts from '../functions/api/admin/writing-drafts.js';
import * as versions from '../functions/api/admin/article-versions.js';
import * as articles from '../functions/api/articles.js';
import * as search from '../functions/api/search-articles.js';
import * as me from '../functions/api/me.js';
import * as overview from '../functions/api/admin/overview.js';
const root=fileURLToPath(new URL('../dist/client/',import.meta.url));
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
const DB={prepare(sql){let vals=[];return{bind(...v){vals=v;return this},async first(){return db.prepare(sql).get(...vals)??null},async all(){return{results:db.prepare(sql).all(...vals)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...vals),meta:{changes:0}};const r=db.prepare(sql).run(...vals);return{meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
const token='1'.repeat(64),owner='owner@example.invalid';
db.prepare("INSERT INTO users(id,email,password_hash,name,email_verified) VALUES(1,?,'unused','测试站长',1)").run(owner);
db.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,1,'2099-01-01 00:00:00')").run(await sha256(token));
const env={DB,ADMIN_EMAIL:owner,CODE_PEPPER:'fixture-only'};
const routes={'/api/admin/posts':posts,'/api/admin/writing-drafts':drafts,'/api/admin/article-versions':versions,'/api/articles':articles,'/api/search-articles':search,'/api/me':me,'/api/admin/overview':overview};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.wasm':'application/wasm'};
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://'+req.headers.host);
  if(url.pathname.startsWith('/api/')){
   const method=req.method,handler=routes[url.pathname]?.['onRequest'+method[0]+method.slice(1).toLowerCase()];
   let out;
   if(handler){const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks);out=await handler({request:new Request(url,{method,headers:req.headers,...(method==='GET'||method==='HEAD'?{}:{body})}),env});}
   else out=Response.json(url.pathname==='/api/comments'?{user:null,comments:[],likes:0,favorites:0,liked:false,favorited:false}:{});
   res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;
  }
  let path=resolve(root,'.'+decodeURIComponent(url.pathname));
  if(path!==root.replace(/\/$/,'')&&!path.startsWith(root))throw Error('invalid path');
  if(statSync(path).isDirectory())path=resolve(path,'index.html');
  res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(readFileSync(path));
 }catch(e){res.writeHead(404);res.end('Not found');}
});
server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
