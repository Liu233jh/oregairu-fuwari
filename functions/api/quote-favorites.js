import {json,currentUser,sameOrigin,readJson} from './_lib.js';
import {validQuoteId} from './_quote-ids.js';
import {canonicalQuoteId,isCuratedQuoteId,QUOTE_ALIASES} from './_quote-curation.js';

export function canonicalFavoriteRows(results){return [...new Set((results||[]).filter(row=>validQuoteId(row.id)).map(row=>canonicalQuoteId(row.id)))];}
export async function quoteFavorites(env,userId){
 const {results}=await env.DB.prepare("SELECT target_id AS id FROM favorites WHERE user_id=? AND target_type='quote' ORDER BY created_at DESC,target_id").bind(userId).all();
 return canonicalFavoriteRows(results);
}
export async function onRequestGet({request,env}){
 const user=await currentUser(env,request);
 if(!user)return json({guest:true,error:'登录后收藏语录'},401);
 return json({userId:user.id,ids:await quoteFavorites(env,user.id)});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);
 if(!user)return json({guest:true,error:'登录后收藏语录'},401);
 const body=await readJson(request);
 if(!body||typeof body.active!=='boolean'||typeof body.id!=='string')return json({error:'缺少有效的语录或收藏状态'},400);
 if(body.userId!==user.id)return json({error:'登录状态已变更，请刷新收藏'},409);
 if(!validQuoteId(body.id))return json({error:'语录不存在'},404);
 const {active}=body,id=canonicalQuoteId(body.id);
 if(active&&!isCuratedQuoteId(id))return json({error:'该历史条目已移出公开语录馆'},404);
 // Desired state, not toggle: retries and multiple devices cannot create duplicates.
 if(active)await env.DB.prepare("INSERT OR IGNORE INTO favorites(user_id,target_type,target_id) VALUES(?,'quote',?)").bind(user.id,id).run();
 else {
  const ids=[id,...Object.keys(QUOTE_ALIASES).filter(key=>QUOTE_ALIASES[key]===id)];
  await env.DB.prepare("DELETE FROM favorites WHERE user_id=? AND target_type='quote' AND target_id IN ("+ids.map(()=>'?').join(',')+")").bind(user.id,...ids).run();
 }
 return json({userId:user.id,id,active});
}
