import{json,currentUser,sameOrigin}from'./_lib.js';
import{publicTarget,publicTargetPredicate}from'./_targets.js';
import {interactionSession,interactionActor,identityResult} from './_public-interaction.js';
const guest=()=>json({error:'先登录'},401);
const mismatch=()=>json({error:'登录状态已变更，请刷新后重试'},409);
const unavailable=()=>json({error:'文章不存在或未发布'},404);

async function legacyToggle(env,request,slug,type,userId){
 // Old clients without a desired state keep their existing toggle behavior.
 const [user,valid]=await Promise.all([currentUser(env,request),publicTarget(env,slug)]);
 if(!user)return guest();
 if(userId!==undefined&&userId!==user.id)return mismatch();
 if(!valid)return unavailable();
 const favorite=type==='favorite';
 const where=favorite?"target_type='post' AND target_id=?":"post_slug=?";
 const table=favorite?'favorites':'likes',db=env.DB;
 const desired=!await db.prepare('SELECT 1 FROM '+table+' WHERE '+where+' AND user_id=?').bind(slug,user.id).first();
 const write=desired?(favorite?db.prepare("INSERT OR IGNORE INTO favorites(user_id,target_type,target_id) VALUES(?,'post',?)").bind(user.id,slug):db.prepare('INSERT OR IGNORE INTO likes(post_slug,user_id) VALUES(?,?)').bind(slug,user.id)):db.prepare('DELETE FROM '+table+' WHERE '+where+' AND user_id=?').bind(slug,user.id);
 const [,result]=await db.batch([write,db.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) AS active FROM '+table+' WHERE '+where).bind(user.id,slug)]);
 const n=result.results?.[0];
 return json({active:!!n?.active,[favorite?'favorites':'likes']:n?.n||0});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const{slug,type,active,userId}=await request.json().catch(()=>({}));
 if(!slug||!['like','favorite'].includes(type)||(active!==undefined&&typeof active!=='boolean'))return json({error:'缺少有效文章或互动类型'},400);
 if(active===undefined)return legacyToggle(env,request,slug,type,userId);
 const hash=await interactionSession(request);
 if(!hash)return guest();
 const db=env.DB,identity=interactionActor(hash),guard=interactionActor(hash,userId),target=publicTargetPredicate(slug);
 const identify=db.prepare(identity.sql).bind(...identity.args);
 if(target.sql==='0'){
  const user=await identify.first();
  if(!user)return guest();
  if(userId!==undefined&&userId!==user.id)return mismatch();
  return unavailable();
 }
 const favorite=type==='favorite',table=favorite?'favorites':'likes';
 const where=favorite?"target_type='post' AND target_id=?":"post_slug=?";
 // The effective account, claim match and publication predicate are checked
 // inside the mutation itself, in the same D1 transaction as the returned
 // identity, target state and counts. A late session revocation cannot turn
 // a stale identity read into a write. No cookie or role is cached.
 const write=active
  ?favorite?db.prepare("INSERT OR IGNORE INTO favorites(user_id,target_type,target_id) SELECT actor.id,'post',? FROM ("+guard.sql+") actor WHERE "+target.sql).bind(slug,...guard.args,...target.args)
   :db.prepare("INSERT OR IGNORE INTO likes(post_slug,user_id) SELECT ?,actor.id FROM ("+guard.sql+") actor WHERE "+target.sql).bind(slug,...guard.args,...target.args)
  :db.prepare('DELETE FROM '+table+' WHERE '+where+' AND user_id=('+guard.sql+') AND '+target.sql).bind(slug,...guard.args,...target.args);
 const count=db.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id=('+identity.sql+')),0) AS active FROM '+table+' WHERE '+where).bind(...identity.args,slug);
 const [actor,...results]=await db.batch([
  identify,
  ...(target.lookup?[db.prepare('SELECT '+target.sql+' AS valid').bind(...target.args)]:[]),
  write,count
 ]);
 const id=identityResult(actor);
 if(id===null)return guest();
 if(userId!==undefined&&userId!==id)return mismatch();
 if(target.lookup&&!results[0]?.results?.[0]?.valid)return unavailable();
 const n=results.at(-1)?.results?.[0];
 return json({active:!!n?.active,[favorite?'favorites':'likes']:n?.n||0});
}
