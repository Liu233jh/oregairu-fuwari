import {json,sameOrigin,readJson} from './_lib.js';
import {interactionSession,interactionActor,identityResult} from './_public-interaction.js';
import {validQuoteId} from './_quote-ids.js';
import {canonicalQuoteId,isCuratedQuoteId,QUOTE_ALIASES} from './_quote-curation.js';

export function canonicalFavoriteRows(results){return [...new Set((results||[]).filter(row=>validQuoteId(row.id)).map(row=>canonicalQuoteId(row.id)))];}
export async function quoteFavorites(env,userId){
 const {results}=await env.DB.prepare("SELECT target_id AS id FROM favorites WHERE user_id=? AND target_type='quote' ORDER BY created_at DESC,target_id").bind(userId).all();
 return canonicalFavoriteRows(results);
}
const signin=()=>json({guest:true,error:'登录后收藏语录'},401);
export async function onRequestGet({request,env}){
 const hash=await interactionSession(request);if(!hash)return signin();
 const actor=interactionActor(hash),db=env.DB;
 const [identity,rows]=await db.batch([
  db.prepare(actor.sql).bind(...actor.args),
  db.prepare("SELECT target_id AS id FROM favorites WHERE user_id=("+actor.sql+") AND target_type='quote' ORDER BY created_at DESC,target_id").bind(...actor.args)
 ]);
 const id=identityResult(identity);if(id===null)return signin();
 return json({userId:id,ids:canonicalFavoriteRows(rows?.results)});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const hash=await interactionSession(request);if(!hash)return signin();
 const body=await readJson(request);
 const goodBody=!!body&&typeof body.active==='boolean'&&typeof body.id==='string';
 const valid=goodBody&&validQuoteId(body.id),id=valid?canonicalQuoteId(body.id):null,active=body?.active;
 const eligible=valid&&(!active||isCuratedQuoteId(id));
 const db=env.DB,actor=interactionActor(hash),guard=interactionActor(hash,body?.userId,true);
 let write;
 // The session and strictly matched numeric account claim travel with the
 // desired-state write. The transaction never accepts a client userId alone.
 if(eligible){
  if(active)write=db.prepare("INSERT OR IGNORE INTO favorites(user_id,target_type,target_id) SELECT actor.id,'quote',? FROM ("+guard.sql+") actor").bind(id,...guard.args);
  else {
   const ids=[id,...Object.keys(QUOTE_ALIASES).filter(key=>QUOTE_ALIASES[key]===id)];
   write=db.prepare("DELETE FROM favorites WHERE user_id=("+guard.sql+") AND target_type='quote' AND target_id IN ("+ids.map(()=>'?').join(',')+")").bind(...guard.args,...ids);
  }
 }
 const [identity]=await db.batch([db.prepare(actor.sql).bind(...actor.args),...(write?[write]:[])]);
 const userId=identityResult(identity);if(userId===null)return signin();
 if(!goodBody)return json({error:'缺少有效的语录或收藏状态'},400);
 if(body.userId!==userId)return json({error:'登录状态已变更，请刷新收藏'},409);
 if(!valid)return json({error:'语录不存在'},404);
 if(!eligible)return json({error:'该历史条目已移出公开语录馆'},404);
 return json({userId,id,active});
}
