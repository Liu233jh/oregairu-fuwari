import {auditMutation} from './_session-security.js';
import {json,currentUser,sameOrigin,readJson} from './_lib.js';
import {rateLimit} from './_rate.js';
import {avatarMap,avatarFields,displayNickname} from './_profiles.js';

const reasons = new Set(['spam','abuse','privacy','spoiler','other']);
const errors = (error,status) => json({error},status);
async function verifiedUser(env,request){
 const user=await currentUser(env,request);
 if(!user)return null;
 const result=await env.DB.prepare("SELECT email_verified FROM users WHERE id=?").bind(user.id).first();
 return result?.email_verified===1?user:null;
}
const validId = value => Number.isSafeInteger(value) && value>0;
const publicVisibility = "e.status='visible' AND (e.parent_id IS NULL OR EXISTS(SELECT 1 FROM guestbook_entries root WHERE root.id=e.parent_id AND root.parent_id IS NULL AND root.status='visible'))";
const limit = 16;
function sanitize(row,admin=false,avatars=new Map()){
 return {id:row.id,parent_id:row.parent_id,content:row.body,nickname:displayNickname(row.nickname),...(avatars.get(row.owner_id)||avatarFields(row.owner_id,null)),created_at:row.created_at,pinned:!!row.pinned,featured:!!row.featured,liked:!!row.liked,owns:!!row.owns,likes:row.likes||0,replies:row.replies||0,reported:!!row.reported,...(admin?{status:row.status,reports:row.reports||0}: {})};
}
function selectEntries(){
 return `SELECT e.id,e.user_id AS owner_id,e.parent_id,e.body,e.created_at,e.status,e.pinned,e.featured,u.name nickname,
  CASE WHEN e.user_id=? THEN 1 ELSE 0 END owns,
  EXISTS(SELECT 1 FROM guestbook_likes gl WHERE gl.entry_id=e.id AND gl.user_id=?) liked,
  EXISTS(SELECT 1 FROM guestbook_reports gr WHERE gr.entry_id=e.id AND gr.user_id=?) reported,
  (SELECT COUNT(*) FROM guestbook_likes gl WHERE gl.entry_id=e.id) likes,
  (SELECT COUNT(*) FROM guestbook_entries child WHERE child.parent_id=e.id AND child.status='visible') replies,
  (SELECT COUNT(*) FROM guestbook_reports gr WHERE gr.entry_id=e.id AND gr.status='open') reports
 FROM guestbook_entries e JOIN users u ON u.id=e.user_id`;
}

async function get({request,env}){
 const user=await verifiedUser(env,request);
 const admin=user?.role==='admin', params=new URL(request.url).searchParams;
 if(params.get('summary')==='1'){
  if(!admin)return errors('仅站长可查看统计',403);
  const stats=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM guestbook_entries e WHERE e.status='visible' AND (e.parent_id IS NULL OR EXISTS(SELECT 1 FROM guestbook_entries root WHERE root.id=e.parent_id AND root.parent_id IS NULL AND root.status='visible'))) entries,(SELECT COUNT(*) FROM guestbook_reports WHERE status='open') reports,(SELECT COUNT(DISTINCT entry_id) FROM guestbook_reports WHERE status='open') pending").first();
  return json(stats);
 }
 const mode=params.get('view')||'public';
 if(!['public','mine','moderation','reports'].includes(mode))return errors('无效的留言视图',400);
 if(mode==='mine'&&!user)return errors('请先登录',401);
 if(['moderation','reports'].includes(mode)&&!admin)return errors('仅站长可以访问管理视图',403);
 const page=Number(params.get('page')||1);
 if(!Number.isSafeInteger(page)||page<1||page>500)return errors('页码无效',400);
 const thread=params.has('thread')?Number(params.get('thread')):null;
 if(thread!==null&&(!validId(thread)||mode!=='public'))return errors('无效的留言编号',400);
 const id=user?.id??-1;
 let where,bind=[],order;
 if(mode==='public'){
  if(thread!==null){
   const root=await env.DB.prepare("SELECT id FROM guestbook_entries WHERE id=? AND parent_id IS NULL AND status='visible'").bind(thread).first();
   if(!root)return errors('留言不存在或已隐藏',404);
   where=`e.parent_id=? AND ${publicVisibility}`;bind=[thread];order='e.id ASC';
  }else{where="e.parent_id IS NULL AND e.status='visible'";order='e.pinned DESC,e.id DESC'}
 }else if(mode==='mine'){
  where="e.user_id=? AND e.status<>'deleted'";bind=[id];order='e.id DESC';
 }else if(mode==='reports'){
  where="EXISTS(SELECT 1 FROM guestbook_reports gr WHERE gr.entry_id=e.id AND gr.status='open')";order='e.id DESC';
 }else{where="e.status<>'deleted'";order='e.id DESC'}
 const {results}=await env.DB.prepare(`${selectEntries()} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(id,id,id,...bind,limit+1,(page-1)*limit).all();
 const avatars=await avatarMap(env,[...results.slice(0,limit).map(r=>r.owner_id),...(user?[user.id]:[])]);
 const entries=results.slice(0,limit).map(r=>({...sanitize(r,admin,avatars),...(mode==='mine'?{status:r.status}: {})}));
 if(mode==='reports'){
  for(const entry of entries){
   const {results:summary}=await env.DB.prepare("SELECT reason,COUNT(*) count FROM guestbook_reports WHERE entry_id=? AND status='open' GROUP BY reason").bind(entry.id).all();
   entry.reportReasons=summary;
  }
 }
 return json({entries,hasMore:results.length>limit&&page<500,page,viewer:user?{signedIn:true,admin,id:user.id,nickname:displayNickname(user.nickname),...(avatars.get(user.id)||avatarFields(user.id,null))}:null});
}

async function post({request,env}){
 if(!sameOrigin(request))return errors('请求来源不正确，请刷新页面',403);
 const user=await verifiedUser(env,request);
 if(!user)return errors('请先登录',401);
 if(Number(request.headers.get('content-length')||0)>16000)return errors('内容过长',413);
 const data=await readJson(request); if(!data)return errors('无效的请求内容',400);
 if(data.userId!==user.id)return json({error:'登录状态已变化，请重新确认。',reason:'identity_changed'},409);
 const action=data.action;
 if(!['create','like','report','delete','hide','restore','pin','feature','resolve'].includes(action))return errors('未知操作',400);
 const admin=user.role==='admin', mod=['hide','restore','pin','feature','resolve'].includes(action);
 if(mod&&!admin)return errors('仅站长可以执行此操作',403);
 // Separate discussion, lightweight reaction and admin counters; generous normal-user allowance.
 const category=mod?'moderate':action==='create'?'create':action==='report'?'report':'interact';
 const max={moderate:120,create:24,report:20,interact:100}[category];
 if(!await rateLimit(env,'guestbook-'+category,String(user.id),max,600))
  return errors('操作太频繁了，稍后再试',429);
 if(action==='create'){
  const text=typeof data.content==='string'?data.content.trim():'';
  const parent=data.parent_id??null;
  if(parent!==null&&!validId(parent))return errors('回复对象无效',400);
  const maxLength=parent===null?1200:500;
  if(!text||text.length>maxLength)return errors(`请输入 1-${maxLength} 字的内容`,400);
  if(/https?:\/\/|www\./i.test(text))return errors('留言暂不支持外部链接',400);
  if(parent===null){
   const r=await env.DB.prepare('INSERT INTO guestbook_entries(user_id,body) VALUES(?,?)').bind(user.id,text).run();
   return json({ok:true,id:r.meta.last_row_id},201);
  }
  const r=await env.DB.prepare("INSERT INTO guestbook_entries(user_id,parent_id,body) SELECT ?,id,? FROM guestbook_entries WHERE id=? AND parent_id IS NULL AND status='visible'").bind(user.id,text,parent).run();
  return r.meta?.changes===1?json({ok:true,id:r.meta.last_row_id},201):errors('只能回复仍然公开的主留言',404);
 }
 const id=data.id;
 if(!validId(id))return errors('无效的留言编号',400);
 if(action==='delete'){
  // Preserve a tombstone; deleting the root hides all replies publicly.
  const r=await env.DB.prepare("UPDATE guestbook_entries SET status='deleted',body='',pinned=0,featured=0 WHERE id=? AND user_id=? AND status<>'deleted'").bind(id,user.id).run();
  return r.meta?.changes===1?json({ok:true}):errors('留言不存在或无权删除',404);
 }
 if(action==='hide'||action==='restore'){
  const from=action==='hide'?'visible':'hidden',to=action==='hide'?'hidden':'visible';
  const r=await auditMutation(env,user.id,env.DB.prepare("UPDATE guestbook_entries SET status=? WHERE id=? AND status=?").bind(to,id,from),'guestbook.moderated',action+':'+id);
  return r.meta?.changes===1?json({ok:true}):errors('留言不存在或状态已变化',404);
 }
 if(action==='pin'||action==='feature'){
  if(typeof data.value!=='boolean')return errors('无效的设置值',400);
  const field=action==='pin'?'pinned':'featured';
  const r=await auditMutation(env,user.id,env.DB.prepare(`UPDATE guestbook_entries SET ${field}=? WHERE id=? AND parent_id IS NULL AND status='visible'`).bind(+data.value,id),'guestbook.moderated',action+':'+id);
  return r.meta?.changes===1?json({ok:true}):errors('仅可设置公开主留言',404);
 }
 if(action==='resolve'){
  const r=await auditMutation(env,user.id,env.DB.prepare("UPDATE guestbook_reports SET status='resolved' WHERE entry_id=? AND status='open'").bind(id),'guestbook.moderated',action+':'+id);
  return r.meta?.changes?json({ok:true}):errors('没有待处理举报',404);
 }
 const entry=await env.DB.prepare(`SELECT e.id,e.user_id FROM guestbook_entries e WHERE e.id=? AND ${publicVisibility}`).bind(id).first();
 if(!entry)return errors('留言不存在或已隐藏',404);
 if(action==='like'){
  if(typeof data.value!=='boolean')return errors('无效的点赞状态',400);
  if(data.value){
   await env.DB.prepare(`INSERT OR IGNORE INTO guestbook_likes(entry_id,user_id) SELECT e.id,? FROM guestbook_entries e WHERE e.id=? AND ${publicVisibility}`).bind(user.id,id).run();
  }else await env.DB.prepare('DELETE FROM guestbook_likes WHERE entry_id=? AND user_id=?').bind(id,user.id).run();
  return json({ok:true,liked:data.value});
 }
 if(action==='report'){
  if(!reasons.has(data.reason))return errors('请选择举报原因',400);
  if(entry.user_id===user.id)return errors('无需举报自己的留言，可自行删除',400);
  const r=await env.DB.prepare(`INSERT OR IGNORE INTO guestbook_reports(entry_id,user_id,reason) SELECT e.id,?,? FROM guestbook_entries e WHERE e.id=? AND ${publicVisibility}`).bind(user.id,data.reason,id).run();
  return r.meta?.changes?json({ok:true}):errors('你已举报过或留言已不存在',409);
 }
 return errors('未知操作',400);
}

export async function onRequestGet(ctx){
 try{return await get(ctx)}catch(e){console.error('guestbook read failed',e?.name);return errors('留言簿暂时无法读取，请稍后重试',503)}
}
export async function onRequestPost(ctx){
 try{return await post(ctx)}catch(e){console.error('guestbook write failed',e?.name);return errors('暂时无法保存，内容可以稍后重试',503)}
}
