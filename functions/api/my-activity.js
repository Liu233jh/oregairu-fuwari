import {json} from './_lib.js';
import {quoteFavorites} from './quote-favorites.js';
import {currentMember} from './_profiles.js';
import {validPostSlug} from './_post-ids.js';
export async function onRequestGet({request,env}) {
  let user;
  try { user=await currentMember(env,request); }
  catch { return json({error:'登录状态暂时无法读取，请稍后重试。'},503); }
  if(!user)return json({error:'游客模式：登录后查看个人中心',guest:true},401);
  // All new online activity stores article:<slug>, while legacy static posts
  // store the bare slug. Namespace is authoritative, not the existence of a
  // similarly named article. Old unprefixed activity remains static.
  const query=(sql,...params)=>env.DB.prepare(sql).bind(...params);
  const commentQuery=query(`SELECT c.id,c.target_id AS slug,c.body AS content,c.created_at,a.title,a.status AS article_status FROM comments c LEFT JOIN articles a ON c.target_id LIKE 'article:%' AND a.slug=substr(c.target_id,9) WHERE c.user_id=? AND c.target_type='post' AND c.status='visible' ORDER BY c.id DESC LIMIT 100`,user.id);
  const likeQuery=query(`SELECT l.post_slug AS slug,a.title,a.status AS article_status FROM likes l LEFT JOIN articles a ON l.post_slug LIKE 'article:%' AND a.slug=substr(l.post_slug,9) WHERE l.user_id=? LIMIT 100`,user.id);
  const favoriteQuery=query(`SELECT f.target_id AS slug,a.title,a.status AS article_status FROM favorites f LEFT JOIN articles a ON f.target_id LIKE 'article:%' AND a.slug=substr(f.target_id,9) WHERE f.user_id=? AND f.target_type='post' LIMIT 100`,user.id);
  // One round trip for the three lists; quote failure remains isolated.
  const quoteTask=quoteFavorites(env,user.id).then(ids=>({ids,unavailable:false}),()=>({ids:[],unavailable:true}));
  const [activityRows,quotes]=await Promise.all([env.DB.batch([commentQuery,likeQuery,favoriteQuery]),quoteTask]);
  const [comments,likes,favorites]=activityRows.map(row=>row.results||[]);
  const link=row=>{
    const {article_status,...r}=row;
    const online=typeof r.slug==='string'&&r.slug.startsWith('article:');
    const available=online?article_status==='published':validPostSlug(r.slug);
    return {...r,available,href:!available?null:online?'/articles/?slug='+encodeURIComponent(r.slug.slice(8)):'/posts/'+encodeURIComponent(r.slug)+'/'};
  };
  return json({user,comments:comments.map(link),likes:likes.map(link),favorites:favorites.map(link),quoteFavorites:quotes.ids,quoteFavoritesUnavailable:quotes.unavailable});
}
