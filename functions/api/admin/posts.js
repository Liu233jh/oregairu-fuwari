import {auditMutation} from '../_session-security.js';
import {json,currentUser,sameOrigin,readJson} from '../_lib.js';
async function admin(env,req){const u=await currentUser(env,req);return u?.role==='admin'?u:null}
const normalizeSlug=value=>value.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g,'-').replace(/^-|-$/g,'');
export async function onRequestGet({request,env}){
 if(!await admin(env,request))return json({error:'仅管理员'},403);
 const{results}=await env.DB.prepare('SELECT * FROM articles ORDER BY created_at DESC').all();
 return json({articles:results});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const actor=await admin(env,request);if(!actor)return json({error:'仅管理员，请用站长邮箱登录'},403);
 const body=await readJson(request);
 if(!body)return json({error:'请求格式不正确'},400);
 const {slug,title,description='',content,tags='',status,originalSlug}=body;
 if(typeof title!=='string'||typeof content!=='string'||!title.trim()||!content.trim())
  return json({error:'标题和正文必填'},400);
 if(title.length>200||content.length>100000||typeof description!=='string'||description.length>500||typeof tags!=='string'||tags.length>500)
  return json({error:'文章字段长度或格式不符合要求'},400);
 if(slug!==undefined&&typeof slug!=='string')return json({error:'文章链接格式不正确'},400);
 if(status!=='draft'&&status!=='published')return json({error:'文章状态不正确'},400);
 const s=normalizeSlug(slug||title);
 if(!s||s.length>120)return json({error:'请输入有效的文章链接 slug'},400);
 let result;
 if(originalSlug!==undefined&&originalSlug!==''){
  if(typeof originalSlug!=='string'||originalSlug!==s)return json({error:'已创建文章的链接不可直接变更'},400);
  result=await auditMutation(env,actor.id,env.DB.prepare(`UPDATE articles SET title=?,description=?,content=?,tags=?,status=? WHERE slug=?`)
    .bind(title.trim(),description,content,tags,status,s),'article.updated',s);
  if(result.meta?.changes!==1)return json({error:'文章已不存在'},404);
 }else{
  // A new draft must never silently overwrite an existing article with the same slug.
  result=await auditMutation(env,actor.id,env.DB.prepare(`INSERT INTO articles(slug,title,description,content,tags,status)
    VALUES(?,?,?,?,?,?) ON CONFLICT(slug) DO NOTHING`).bind(s,title.trim(),description,content,tags,status),'article.created',s);
  if(result.meta?.changes!==1)return json({error:'文章链接已存在，请另选 slug 或从列表编辑'},409);
 }
 return json({ok:true,slug:s,url:'/articles/?slug='+encodeURIComponent(s)});
}
export async function onRequestDelete({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const actor=await admin(env,request);if(!actor)return json({error:'仅管理员'},403);
 const{slug}=await readJson(request)||{};
 if(typeof slug!=='string'||!slug||slug.length>120)return json({error:'缺少有效 slug'},400);
 const result=await auditMutation(env,actor.id,env.DB.prepare('DELETE FROM articles WHERE slug=?').bind(slug),'article.deleted',slug);
 if(result.meta?.changes!==1)return json({error:'文章不存在'},404);
 return json({ok:true});
}
