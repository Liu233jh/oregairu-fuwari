import {auditMutation} from './_session-security.js';
import{json,currentUser,sameOrigin,cookie,sha256}from'./_lib.js';
import {currentMember,memberFromRow,MEMBER_SESSION_SQL,avatarFields,displayNickname} from './_profiles.js';
import{publicTarget,publicTargetPredicate}from'./_targets.js';
import {interactionSession,interactionActor,identityResult} from './_public-interaction.js';
const commentColumns="c.id,c.user_id,c.body AS content,c.created_at,u.name AS nickname";
const commentWhere=" WHERE c.target_type='post' AND c.target_id=? AND c.status='visible' ORDER BY c.created_at ASC,c.id ASC LIMIT 200";
const commentJoin=" FROM comments c JOIN users u ON u.id=c.user_id";
const withAvatars="SELECT "+commentColumns+",p.avatar_key,p.avatar_version"+commentJoin+" LEFT JOIN member_profiles p ON p.user_id=c.user_id"+commentWhere;
const noAvatars="SELECT "+commentColumns+commentJoin+commentWhere;
function articleResponse(user,rows,likes,favs){
 const comments=(rows||[]).map(c=>{const {avatar_key,avatar_version,...record}=c;return {...record,nickname:displayNickname(c.nickname),...avatarFields(c.user_id,{avatar_key,avatar_version})}});
 return json({user,comments,likes:likes?.n||0,favorites:favs?.n||0,liked:!!likes?.active,favorited:!!favs?.active});
}
export async function onRequestGet({request,env}){
 const slug=new URL(request.url).searchParams.get('slug')||'';
 const target=publicTargetPredicate(slug);
 if(target.sql==='0')return json({error:'文章不存在或未发布'},404);
 const db=env.DB,token=cookie(request,'session');
 const hash=token&&/^[a-f0-9]{64}$/.test(token)?await sha256(token):null;
 try{
  const viewer=hash?"(SELECT user_id FROM sessions WHERE id=? AND expires_at>datetime('now'))":"-1";
  const params=hash?[hash,slug]:[slug];
  const results=await db.batch([
   ...(target.lookup?[db.prepare('SELECT '+target.sql+' AS valid').bind(...target.args)]:[]),
   ...(hash?[db.prepare(MEMBER_SESSION_SQL).bind(hash)]:[]),
   db.prepare(withAvatars).bind(slug),
   db.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id='+viewer+'),0) active FROM likes WHERE post_slug=?').bind(...params),
   db.prepare("SELECT COUNT(*) n,COALESCE(MAX(user_id="+viewer+"),0) active FROM favorites WHERE target_type='post' AND target_id=?").bind(...params),
  ]);
  if(target.lookup&&!results.shift().results?.[0]?.valid)return json({error:'文章不存在或未发布'},404);
  const user=hash?await memberFromRow(env,results.shift().results?.[0]):null;
  return articleResponse(user,results[0].results,results[1].results?.[0],results[2].results?.[0]);
 }catch{
  // Preserve old deployments without the additive profile table. Re-check
  // the publication predicate before performing any fallback reads.
  if(!await publicTarget(env,slug))return json({error:'文章不存在或未发布'},404);
  const user=await currentMember(env,request),viewer=user?.id??0;
  const [rows,likes,favs]=await Promise.all([
   db.prepare(withAvatars).bind(slug).all().catch(()=>db.prepare(noAvatars).bind(slug).all()),
   db.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) active FROM likes WHERE post_slug=?').bind(viewer,slug).first(),
   db.prepare("SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) active FROM favorites WHERE target_type='post' AND target_id=?").bind(viewer,slug).first(),
  ]);
  return articleResponse(user,rows.results,likes,favs);
 }
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const hash=await interactionSession(request);
 if(!hash)return json({error:'先登录'},401);
 const {slug,content,userId}=await request.json().catch(()=>({}));
 const text=typeof content==='string'?content.trim():'';
 const contentOK=!!slug&&text.length>=1&&text.length<=500;
 const links=/https?:\/\//i.test(text);
 const target=publicTargetPredicate(slug),db=env.DB,identity=interactionActor(hash),guard=interactionActor(hash,userId);
 const created_at=new Date().toISOString().slice(0,19).replace('T',' ');
 const write=contentOK&&target.sql!=='0'&&!links;
 const results=await db.batch([
  db.prepare(identity.sql).bind(...identity.args),
  ...(contentOK&&target.lookup?[db.prepare('SELECT '+target.sql+' AS valid').bind(...target.args)]:[]),
  ...(write?[db.prepare("INSERT INTO comments(user_id,target_type,target_id,body,created_at) SELECT actor.id,'post',?,?,? FROM ("+guard.sql+") actor WHERE "+target.sql)
   .bind(slug,text,created_at,...guard.args,...target.args)]:[])
 ]);
 const id=identityResult(results[0]);
 if(id===null)return json({error:'先登录'},401);
 if(userId!==undefined&&userId!==id)return json({error:'登录状态已变更，请刷新后重试'},409);
 if(!contentOK)return json({error:'评论1-500字'},400);
 if(target.sql==='0'||(target.lookup&&!results[1]?.results?.[0]?.valid))return json({error:'文章不存在或未发布'},404);
 if(links)return json({error:'评论暂不允许链接'},400);
 const result=results.at(-1);
 if(result?.meta?.changes!==1)return json({error:'登录或文章状态已变化，请刷新后重试'},409);
 return json({id:result.meta.last_row_id,created_at});
}
export async function onRequestDelete({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{id,userId}=await request.json().catch(()=>({}));
 if(userId!==undefined&&userId!==user.id)return json({error:'登录状态已变更，请刷新后重试'},409);
 if(!Number.isSafeInteger(id)||id<1)return json({error:'缺少有效的评论编号'},400);
 const mutation=env.DB.prepare("UPDATE comments SET status='deleted' WHERE id=? AND status='visible' AND (user_id=? OR ?='admin')").bind(id,user.id,user.role);
 const changed=user.role==='admin'?await auditMutation(env,user.id,mutation,'comment.deleted',String(id)):await mutation.run();
 if(!(changed.meta?.changes>0))return json({error:'评论不存在或无权限'},404);
 return json({ok:true});
}
