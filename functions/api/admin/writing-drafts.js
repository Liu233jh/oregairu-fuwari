// Private recovery copies, separate from articles. One owner, one random
// workspace ID and a version check for every write. No automatic publish.
import {json} from '../_lib.js';
import {adminContext,writeBody,fields,validId,validRevision,draftId,articleSlug,errors,workspaceConflict,adminUnavailable} from './_writing.js';
const MAX_WORKSPACES=30;
async function get({request,env}){
 const ctx=await adminContext(env,request);if(ctx.response)return ctx.response;
 const p=new URL(request.url).searchParams,id=p.get('id');
 const db=env.DB;
 if(id!==null){
  if(!draftId(id))return errors('恢复稿不存在或无权限。',404);
  const draft=await db.prepare(`SELECT id,revision,base_article_id,base_article_revision,base_slug,slug,title,description,tags,content,updated_at
   FROM article_workspaces WHERE id=? AND owner_id=? AND ${ctx.guard}`).bind(id,ctx.user.id,...ctx.args).first();
  return draft?json({draft}):errors('恢复稿不存在或无权限。',404);
 }
 const {results}=await db.prepare(`SELECT id,revision,base_article_id,base_article_revision,base_slug,slug,title,updated_at,length(content) AS content_length
  FROM article_workspaces WHERE owner_id=? AND ${ctx.guard} ORDER BY updated_at DESC,id DESC LIMIT ?`).bind(ctx.user.id,...ctx.args,MAX_WORKSPACES).all();
 return json({drafts:results,max:MAX_WORKSPACES});
}
async function post({request,env}){
 const ctx=await writeBody(env,request);if(ctx.response)return ctx.response;
 const {body,user,guard,args}=ctx;
 if(!draftId(body.id)||!Number.isSafeInteger(body.expectedDraftRevision)||body.expectedDraftRevision<0)return errors('恢复稿身份或版本无效。');
 const parsed=fields(body,{allowEmpty:true});if(parsed.response)return parsed.response;
 const {slug,title,description,tags,content}=parsed.value;
 let baseArticleId=body.baseArticleId??null,baseRevision=body.baseArticleRevision??null,baseSlug=body.baseSlug??null;
 if(baseArticleId===null){
  if(baseRevision!==null||baseSlug!==null)return errors('新稿的文章基线不正确。');
 }else if(!validId(baseArticleId)||!validRevision(baseRevision)||!articleSlug(baseSlug)||slug!==baseSlug)return errors('已建立文章的恢复稿链接不可修改。');
 const db=env.DB;
 let statement;
 if(body.expectedDraftRevision===0){
  statement=db.prepare(`INSERT INTO article_workspaces(id,owner_id,base_article_id,base_article_revision,base_slug,slug,title,description,tags,content)
   SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${guard} AND
   (SELECT COUNT(*) FROM article_workspaces WHERE owner_id=?)<? ON CONFLICT(id) DO NOTHING`)
   .bind(body.id,user.id,baseArticleId,baseRevision,baseSlug,slug,title,description,tags,content,...args,user.id,MAX_WORKSPACES);
 }else{
  statement=db.prepare(`UPDATE article_workspaces SET slug=?,title=?,description=?,tags=?,content=?,revision=revision+1,updated_at=unixepoch()
   WHERE id=? AND owner_id=? AND revision=? AND base_article_id IS ? AND base_article_revision IS ? AND base_slug IS ? AND ${guard}`)
   .bind(slug,title,description,tags,content,body.id,user.id,body.expectedDraftRevision,baseArticleId,baseRevision,baseSlug,...args);
 }
 const result=await db.batch([
  statement,
  db.prepare(`SELECT id,revision,updated_at FROM article_workspaces WHERE id=? AND owner_id=? AND ${guard}`).bind(body.id,user.id,...args)
 ]);
 if(result[0]?.meta?.changes!==1){
  if(!await db.prepare('SELECT 1 AS ok WHERE '+guard).bind(...args).first())return errors('登录状态或二次验证已变化，请重新验证。',403);
  if(body.expectedDraftRevision===0){
   const n=await db.prepare('SELECT COUNT(*) AS n FROM article_workspaces WHERE owner_id=?').bind(user.id).first();
   if(n?.n>=MAX_WORKSPACES)return errors('恢复稿已达到 30 份上限，不会自动删除旧稿。请先清理不需要的恢复稿。',409,'workspace_limit');
  }
  return workspaceConflict();
 }
 const draft=result[1]?.results?.[0];
 return draft?json({ok:true,...draft}):adminUnavailable();
}
async function remove({request,env}){
 const ctx=await writeBody(env,request);if(ctx.response)return ctx.response;
 const {body,user,guard,args}=ctx;
 if(!draftId(body.id)||!validRevision(body.expectedDraftRevision))return errors('恢复稿身份或版本无效。');
 const result=await env.DB.prepare(`DELETE FROM article_workspaces WHERE id=? AND owner_id=? AND revision=? AND ${guard}`)
  .bind(body.id,user.id,body.expectedDraftRevision,...args).run();
 if(result.meta?.changes!==1){
  if(!await env.DB.prepare('SELECT 1 AS ok WHERE '+guard).bind(...args).first())return errors('登录状态或二次验证已变化，请重新验证。',403);
  return workspaceConflict();
 }
 return json({ok:true});
}
export async function onRequestGet(ctx){try{return await get(ctx)}catch{return adminUnavailable()}}
export async function onRequestPost(ctx){try{return await post(ctx)}catch{return adminUnavailable()}}
export async function onRequestDelete(ctx){try{return await remove(ctx)}catch{return adminUnavailable()}}
