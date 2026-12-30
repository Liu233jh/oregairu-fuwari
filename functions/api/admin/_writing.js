// Shared authority and validation for the editor, recovery workspaces and article history.
import {json,currentUser,cookie,sha256,canonicalEmail,sameOrigin,readJson} from '../_lib.js';
export const errors=(error,status=400,reason)=>json({error,...(reason?{reason}:{})},status);
export const validId=x=>Number.isSafeInteger(x)&&x>0;
export const validRevision=validId;
export const draftId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export const articleSlug=x=>typeof x==='string'&&x.length>0&&x.length<=120;
export const normalizeSlug=value=>value.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g,'-').replace(/^-|-$/g,'');
export const writingLimits={slug:120,title:200,description:500,tags:500,content:100000};
export function fields(data,{allowEmpty=false}={}){
 const result={};
 for(const [name,max] of Object.entries(writingLimits)){
  const value=data[name]??'';
  if(typeof value!=='string'||value.length>max)return {response:errors('文章字段长度或格式不符合要求（'+name+'）。')};
  result[name]=value;
 }
 if(!allowEmpty&&(!result.title.trim()||!result.content.trim()))return {response:errors('标题和正文必填。')};
 return {value:result};
}
export async function adminContext(env,request,write=false){
 if(write&&!sameOrigin(request))return {response:errors('请求来源不合法。',403)};
 const user=await currentUser(env,request),token=cookie(request,'session');
 // currentUser incorporates the configured allowlist, verified email and
 // an enrolled administrator's current MFA session, without trusting UI flags.
 if(user?.role!=='admin'||!token||!(/^[a-f0-9]{64}$/).test(token))return {response:errors('仅站长可操作；若已启用二次验证，请先完成。',403)};
 const hash=await sha256(token),address=canonicalEmail(user.email);
 // Re-check the same authority inside each write statement so a revocation,
 // MFA expiry/reset or role change while a request is in flight cannot write.
 // 0008 is a prerequisite; do not bypass a missing security table.
 const guard=`EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
 LEFT JOIN admin_mfa m ON m.user_id=u.id LEFT JOIN auth_session_devices d ON d.session_id=s.id
 WHERE s.id=? AND u.id=? AND s.expires_at>datetime('now') AND u.email_verified=1
 AND lower(trim(u.email))=? AND (?=1 OR u.role='admin')
 AND (m.user_id IS NULL OR (d.mfa_version=m.version AND d.mfa_until>unixepoch())))`;
 const args=[hash,user.id,address,typeof env.ADMIN_EMAIL==='string'?1:0];
 const authorized=await env.DB.prepare('SELECT 1 AS ok WHERE '+guard).bind(...args).first();
 if(!authorized)return {response:errors('登录状态或二次验证已变化，请重新验证。',403)};
 return {user,guard,args};
}
export async function writeBody(env,request){
 const auth=await adminContext(env,request,true);
 if(auth.response)return auth;
 // JSON worst-case escapes and multibyte characters for 100k text fit here.
 const body=await readJson(request,700*1024);
 if(!body)return {response:errors('请求格式不正确或文章过长。',400)};
 if(body.expectedUserId!==auth.user.id)return {response:errors('登录账号已变化，未保存；请重新打开编辑器。',409,'account_changed')};
 return {...auth,body};
}
export const currentRevision='(SELECT MAX(v.revision) FROM article_versions v WHERE v.article_id=articles.id)';
export function revisionConflict(){return errors('其他设备已修改或删除这篇文章。你的当前文字未覆盖服务器版本，请保留恢复稿后重新打开最新文章。',409,'article_conflict')}
export function workspaceConflict(){return errors('恢复稿已被另一设备更新或删除，未覆盖。可另存独立恢复副本或重新打开服务器版本。',409,'workspace_conflict')}
export const adminUnavailable=()=>errors('写作服务暂不可用。请确认站长安全与写作数据库迁移已完成；当前文字不会自动发布。',503);
