import {json,currentUser} from './_lib.js';
import {quoteFavorites} from './quote-favorites.js';
import {enrichUser} from './_profiles.js';
import {validPostSlug} from './_post-ids.js';
export async function onRequestGet({request,env}) {
  let user;
  try { user=await currentUser(env,request); }
  catch { return json({error:'登录状态暂时无法读取，请稍后重试。'},503); }
  if(!user)return json({error:'游客模式：登录后查看个人中心',guest:true},401);
  // All new online activity stores article:<slug>, while legacy static posts
  // store the bare slug. Namespace is authoritative, not the existence of a
  // similarly named article. Old unprefixed activity remains static.
  const query=async(sql,...params)=>(await env.DB.prepare(sql).bind(...params).all()).results||[];
  const comments=await query(`SELECT c.id,c.target_id AS slug,c.body AS content,c.created_at,a.title,a.status AS article_status FROM comments c LEFT JOIN articles a ON c.target_id='article:'||a.slug WHERE c.user_id=? AND c.target_type='post' AND c.status='visible' ORDER BY c.id DESC LIMIT 100`,user.id);
  const likes=await query(`SELECT l.post_slug AS slug,a.title,a.status AS article_status FROM likes l LEFT JOIN articles a ON l.post_slug='article:'||a.slug WHERE l.user_id=? LIMIT 100`,user.id);
  const favorites=await query(`SELECT f.target_id AS slug,a.title,a.status AS article_status FROM favorites f LEFT JOIN articles a ON f.target_id='article:'||a.slug WHERE f.user_id=? AND f.target_type='post' LIMIT 100`,user.id);
  const link=row=>{
    const {article_status,...r}=row;
    const online=typeof r.slug==='string'&&r.slug.startsWith('article:');
    const available=online?article_status==='published':validPostSlug(r.slug);
    return {...r,available,href:!available?null:online?'/articles/?slug='+encodeURIComponent(r.slug.slice(8)):'/posts/'+encodeURIComponent(r.slug)+'/'};
  };
  // A failed optional quote lookup must not hide the account or other activity.
  let ids=[],quoteFavoritesUnavailable=false;
  try { ids=await quoteFavorites(env,user.id); }
  catch { quoteFavoritesUnavailable=true; }
  return json({user:await enrichUser(env,user),comments:comments.map(link),likes:likes.map(link),favorites:favorites.map(link),quoteFavorites:ids,quoteFavoritesUnavailable});
}
