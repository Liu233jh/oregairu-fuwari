import {json} from '../_lib.js';
import {adminContext,writeBody,fields,normalizeSlug,validId,validRevision,articleSlug,currentRevision,errors,revisionConflict,adminUnavailable} from './_writing.js';
// Ensure a partially installed/broken version trigger can never allow a stale
// article update. The latest version must exactly describe the current row.
const consistent="EXISTS(SELECT 1 FROM article_versions v WHERE v.article_id=articles.id AND v.revision="+currentRevision+" AND v.title IS articles.title AND v.description IS articles.description AND v.content IS articles.content AND v.tags IS articles.tags AND v.status IS articles.status)";
async function get({request,env}){
 const ctx=await adminContext(env,request);if(ctx.response)return ctx.response;
 const {results}=await env.DB.prepare(`SELECT articles.*,${currentRevision} AS revision FROM articles WHERE ${ctx.guard} ORDER BY created_at DESC,id DESC`).bind(...ctx.args).all();
 return json({articles:results});
}
async function post({request,env}){
 const ctx=await writeBody(env,request);if(ctx.response)return ctx.response;
 const {body,user,guard,args}=ctx;
 const parsed=fields(body);if(parsed.response)return parsed.response;
 const {slug,title,description,tags,content}=parsed.value;
 const {status,originalSlug}=body;
 if(status!=='draft'&&status!=='published')return errors('文章状态不正确。');
 const s=normalizeSlug(slug||title);
 if(!articleSlug(s))return errors('请输入有效的文章链接 slug。');
 const db=env.DB;
 let statement,event;
 if(originalSlug!==undefined&&originalSlug!==''){
  if(originalSlug!==s||!validId(body.expectedArticleId)||!validRevision(body.expectedRevision))return errors('文章链接或版本标识无效；请重新打开这篇文章。',409,'article_conflict');
  statement=db.prepare(`UPDATE articles SET title=?,description=?,content=?,tags=?,status=?
   WHERE slug=? AND id=? AND ${currentRevision}=? AND ${consistent} AND ${guard}`)
   .bind(title.trim(),description,content,tags,status,s,body.expectedArticleId,body.expectedRevision,...args);
  event='article.updated';
 }else{
  // A new article cannot clobber a prior article sharing its slug.
  statement=db.prepare(`INSERT INTO articles(slug,title,description,content,tags,status)
   SELECT ?,?,?,?,?,? WHERE ${guard} ON CONFLICT(slug) DO NOTHING`)
   .bind(s,title.trim(),description,content,tags,status,...args);
  event='article.created';
 }
 // Save and version trigger, audit, and returned revision share one transaction.
 // An old client without an expected revision cannot write over another device.
 const result=await db.batch([
  statement,
  db.prepare(`INSERT INTO admin_security_audit(actor_user_id,event,target)
   SELECT id,?,? FROM users WHERE id=? AND changes()>0`).bind(event,s,user.id),
  // A mutation that did not produce a valid head snapshot must roll back,
  // not commit a new article that future CAS clients cannot safely identify.
  db.prepare(`INSERT INTO article_versions(article_id,revision,source)
   SELECT id,0,'baseline' FROM articles WHERE slug=? AND NOT ${consistent}`).bind(s),
  db.prepare(`SELECT articles.id,articles.slug,articles.status,${currentRevision} AS revision FROM articles
   WHERE slug=? AND ${guard}`).bind(s,...args)
 ]);
 if(result[0]?.meta?.changes!==1){
  const authorized=await db.prepare('SELECT 1 AS ok WHERE '+guard).bind(...args).first();
  if(!authorized)return errors('登录状态或二次验证已变化，请重新验证。',403);
  return originalSlug?revisionConflict():errors('文章链接已存在，请另选 slug 或从列表编辑。',409,'slug_conflict');
 }
 const article=result[3]?.results?.[0];
 if(!article||!validId(article.id)||!validRevision(article.revision))return adminUnavailable();
 return json({ok:true,id:article.id,slug:article.slug,status:article.status,revision:article.revision,url:'/articles/?slug='+encodeURIComponent(article.slug)});
}
async function remove({request,env}){
 const ctx=await writeBody(env,request);if(ctx.response)return ctx.response;
 const {body,user,guard,args}=ctx;
 if(!articleSlug(body.slug)||!validId(body.expectedArticleId)||!validRevision(body.expectedRevision))return errors('缺少有效文章及版本标识，请重新打开列表。',409,'article_conflict');
 const db=env.DB;
 const result=await db.batch([
  db.prepare(`DELETE FROM articles WHERE slug=? AND id=? AND ${currentRevision}=? AND ${consistent} AND ${guard}`).bind(body.slug,body.expectedArticleId,body.expectedRevision,...args),
  db.prepare(`INSERT INTO admin_security_audit(actor_user_id,event,target) SELECT id,'article.deleted',? FROM users WHERE id=? AND changes()>0`).bind(body.slug,user.id),
  db.prepare('DELETE FROM article_versions WHERE article_id=? AND changes()>0 AND NOT EXISTS(SELECT 1 FROM articles WHERE id=?)').bind(body.expectedArticleId,body.expectedArticleId)
 ]);
 if(result[0]?.meta?.changes!==1){
  const authorized=await db.prepare('SELECT 1 AS ok WHERE '+guard).bind(...args).first();
  return authorized?revisionConflict():errors('登录状态或二次验证已变化，请重新验证。',403);
 }
 return json({ok:true});
}
export async function onRequestGet(ctx){try{return await get(ctx)}catch{return adminUnavailable()}}
export async function onRequestPost(ctx){try{return await post(ctx)}catch{return adminUnavailable()}}
export async function onRequestDelete(ctx){try{return await remove(ctx)}catch{return adminUnavailable()}}
