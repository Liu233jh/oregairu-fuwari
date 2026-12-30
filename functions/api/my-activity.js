import {json,cookie,sha256} from './_lib.js';
import {quoteFavorites,canonicalFavoriteRows} from './quote-favorites.js';
import {currentMember,memberFromRow,MEMBER_SESSION_SQL} from './_profiles.js';
import {validPostSlug} from './_post-ids.js';
const lists=[
 ["SELECT c.id,c.target_id AS slug,c.body AS content,c.created_at,a.title,a.status AS article_status FROM comments c LEFT JOIN articles a ON c.target_id LIKE 'article:%' AND a.slug=substr(c.target_id,9) WHERE c.user_id=", " AND c.target_type='post' AND c.status='visible' ORDER BY c.id DESC LIMIT 100"],
 ["SELECT l.post_slug AS slug,a.title,a.status AS article_status FROM likes l LEFT JOIN articles a ON l.post_slug LIKE 'article:%' AND a.slug=substr(l.post_slug,9) WHERE l.user_id=", " LIMIT 100"],
 ["SELECT f.target_id AS slug,a.title,a.status AS article_status FROM favorites f LEFT JOIN articles a ON f.target_id LIKE 'article:%' AND a.slug=substr(f.target_id,9) WHERE f.user_id=", " AND f.target_type='post' LIMIT 100"],
];
const quoteSql="SELECT target_id AS id FROM favorites WHERE user_id=";
const quoteSuffix=" AND target_type='quote' ORDER BY created_at DESC,target_id";
const ownSession="(SELECT user_id FROM sessions WHERE id=? AND expires_at>datetime('now'))";
const verifiedSession="(SELECT s.user_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now') AND u.email_verified=1)";
const mailSql="SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN last_admin_message>owner_read_through THEN 1 ELSE 0 END),0) unread FROM commissions WHERE user_id=";
const guest=()=>json({error:'游客模式：登录后查看个人中心',guest:true},401);
const unavailable=()=>json({error:'个人中心暂时无法读取，请稍后重试。'},503);
function link(row){
 const {article_status,...r}=row;
 const online=typeof r.slug==='string'&&r.slug.startsWith('article:');
 const available=online?article_status==='published':validPostSlug(r.slug);
 return {...r,available,href:!available?null:online?'/articles/?slug='+encodeURIComponent(r.slug.slice(8)):'/posts/'+encodeURIComponent(r.slug)+'/'};
}
function response(user,rows,ids,quoteFavoritesUnavailable=false,mailSummary=null){
 if(!user)return guest();
 const [comments,likes,favorites]=rows.map(rows=>rows.map(link));
 return json({user,comments,likes,favorites,quoteFavorites:ids,quoteFavoritesUnavailable,mailSummary});
}
export async function onRequestGet({request,env}){
 const token=cookie(request,'session');
 if(!token||!/^[a-f0-9]{64}$/.test(token))return guest();
 const hash=await sha256(token),db=env.DB;
 try{
  // All six reads are a single D1 batch, each scoped by the same hashed,
  // non-expired cookie. No untrusted client userId or cross-account snapshot.
  const [identity,...data]=await db.batch([
   db.prepare(MEMBER_SESSION_SQL).bind(hash),
   ...lists.map(([a,b])=>db.prepare(a+ownSession+b).bind(hash)),
   db.prepare(quoteSql+ownSession+quoteSuffix).bind(hash),
   db.prepare(mailSql+verifiedSession).bind(hash),
  ]);
  const user=await memberFromRow(env,identity.results?.[0]);
  if(!user)return guest();
  const mail=user.profileEditable?data[4].results?.[0]??null:null;
  return response(user,data.slice(0,3).map(x=>x.results||[]),canonicalFavoriteRows(data[3].results),false,mail);
 }catch{
  // Additive tables may be missing on an older deployment, or an optional
  // quote column may be unavailable. Retain the original fail-soft pathway.
  try{
   const user=await currentMember(env,request);
   if(!user)return guest();
   const quoteTask=quoteFavorites(env,user.id).then(ids=>({ids,unavailable:false}),()=>({ids:[],unavailable:true}));
   const [rows,quotes]=await Promise.all([db.batch(lists.map(([a,b])=>db.prepare(a+'?'+b).bind(user.id))),quoteTask]);
   return response(user,rows.map(r=>r.results||[]),quotes.ids,quotes.unavailable);
  }catch{return unavailable()}
 }
}
