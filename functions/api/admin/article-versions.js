import {json} from '../_lib.js';
import {adminContext,validId,validRevision,errors,adminUnavailable} from './_writing.js';
export async function onRequestGet({request,env}){
 try{
  const ctx=await adminContext(env,request);if(ctx.response)return ctx.response;
  const p=new URL(request.url).searchParams,id=Number(p.get('articleId')),revision=p.get('revision');
  if(!validId(id)||(revision!==null&&!validRevision(Number(revision))))return errors('文章或版本编号无效。');
  const exists=await env.DB.prepare(`SELECT id,slug FROM articles WHERE id=? AND ${ctx.guard}`).bind(id,...ctx.args).first();
  if(!exists)return errors('文章不存在或已删除。',404);
  if(revision!==null){
   const version=await env.DB.prepare(`SELECT revision,title,description,content,tags,status,saved_at,source FROM article_versions
    WHERE article_id=? AND revision=? AND ${ctx.guard}`).bind(id,Number(revision),...ctx.args).first();
   return version?json({articleId:id,slug:exists.slug,version}):errors('历史版本已不存在。仅保留最近 50 个手动保存版本。',404);
  }
  const {results}=await env.DB.prepare(`SELECT revision,title,status,saved_at,source,length(content) AS content_length FROM article_versions
   WHERE article_id=? AND ${ctx.guard} ORDER BY revision DESC LIMIT 50`).bind(id,...ctx.args).all();
  return json({articleId:id,slug:exists.slug,versions:results,max:50});
 }catch{return adminUnavailable()}
}
