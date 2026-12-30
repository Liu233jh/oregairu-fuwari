// Private correspondence. Never expose through public article/guestbook feeds.
import {auditMutation} from './_session-security.js';
import {json,currentUser,sameOrigin,rand} from './_lib.js';
import {rateLimit} from './_rate.js';
import {avatarMap,avatarFields,displayNickname} from './_profiles.js';

const CATEGORIES=new Set(['suggestion','help','correction','other']);
const STATUSES=new Set(['pending','replied','resolved','withdrawn','spam']);
const TICKET_ID=/^[a-f0-9]{32}$/;
const PAGE_SIZE=20, MESSAGE_SIZE=50, BODY_LIMIT=32768;
const ERR_LOGIN={error:'请先登录后查看自己的委托。'};
const ERR_VERIFY={error:'请先完成邮箱验证。'};
const ERR_NOT_FOUND={error:'委托不存在或您没有访问权限。'};
const ERR_STATUS={error:'委托状态已变化，请刷新后重试。'};
const invalid=(body,max)=>typeof body!=='string'||!body.trim()||body.trim().length>max;
// D1 includes rows modified by AFTER INSERT triggers in meta.changes.
// The guarded statement can target at most one ticket; any positive change
// means the mutation succeeded, while zero means the state precondition failed.
const hasChanges=result=>Number(result.meta?.changes)>0;

async function identity(env,request,admin){
 const u=await currentUser(env,request);
 if(!u)return {response:json(ERR_LOGIN,401)};
 const v=await env.DB.prepare('SELECT email_verified FROM users WHERE id=?').bind(u.id).first();
 if(v?.email_verified!==1)return {response:json(ERR_VERIFY,403)};
 if(admin&&u.role!=='admin')return {response:json({error:'仅站长可管理委托。'},403)};
 return {u};
}
function safePage(value){return value===null?1:/^[1-9]\d{0,2}$/.test(value)&&Number(value)<=500?Number(value):null;}
function summarySql(admin){return `SELECT COUNT(*) AS total,
 COALESCE(SUM(CASE WHEN ${admin?'last_owner_message>admin_read_through':'last_admin_message>owner_read_through'} THEN 1 ELSE 0 END),0) AS unread,
 COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) AS pending
 FROM commissions${admin?'': ' WHERE user_id=?'}`;}
function accessQuery(env,id,u,admin){
 const cols='c.id,c.category,c.title,c.status,c.created_at,c.updated_at,c.last_owner_message,c.last_admin_message,c.owner_read_through,c.admin_read_through';
 return env.DB.prepare(`SELECT ${cols}${admin?',u.name AS nickname,c.user_id AS profile_id':''} FROM commissions c${admin?' JOIN users u ON u.id=c.user_id':''} WHERE c.id=?${admin?'':' AND c.user_id=?'}`).bind(id,...(admin?[]:[u.id]));
}
function present(row,admin,avatars=new Map()){
 const {last_owner_message,last_admin_message,owner_read_through,admin_read_through,profile_id,...safe}=row;
 if(admin){safe.nickname=displayNickname(safe.nickname);Object.assign(safe,avatars.get(profile_id)||avatarFields(profile_id,null))}
 const lastIncoming=admin?last_owner_message:last_admin_message;
 const readThrough=admin?admin_read_through:owner_read_through;
 return {...safe,unread:lastIncoming>readThrough,lastIncoming};
}
async function get({request,env}){
 const p=new URL(request.url).searchParams,admin=p.get('admin')==='1';
 const {u,response}=await identity(env,request,admin);
 if(response)return response;
 if(p.get('summary')==='1'){
  const result=await env.DB.prepare(summarySql(admin)).bind(...(admin?[]:[u.id])).first();
  return json({total:result?.total||0,unread:result?.unread||0,pending:result?.pending||0});
 }
 const id=p.get('id'), before=p.get('before');
 if(id!==null){
  if(!TICKET_ID.test(id))return json(ERR_NOT_FOUND,404);
  if(before!==null&&(!/^\d{1,15}$/.test(before)||Number(before)<1))return json({error:'分页参数错误'},400);
  const row=await accessQuery(env,id,u,admin).first();
  if(!row)return json(ERR_NOT_FOUND,404);
  const {results}=await env.DB.prepare(`SELECT id,sender_role,body,created_at FROM commission_messages WHERE commission_id=?${before===null?'':' AND id<?'} ORDER BY id DESC LIMIT ?`).bind(id,...(before===null?[]:[Number(before)]),MESSAGE_SIZE+1).all();
  const hasMore=results.length>MESSAGE_SIZE, messages=results.slice(0,MESSAGE_SIZE).reverse();
  const avatars=admin?await avatarMap(env,[row.profile_id]):new Map();
  return json({ticket:present(row,admin,avatars),messages,nextBefore:hasMore?messages[0].id:null});
 }
 const page=safePage(p.get('page'));
 if(page===null)return json({error:'分页参数错误'},400);
 const filter=p.get('status')||'all';
 if(filter!=='all'&&!STATUSES.has(filter))return json({error:'未知委托状态'},400);
 const where=[...(admin?[]:['c.user_id=?']),...(filter==='all'?[]:['c.status=?'])];
 const cols='c.id,c.category,c.title,c.status,c.created_at,c.updated_at,c.last_owner_message,c.last_admin_message,c.owner_read_through,c.admin_read_through';
 const args=[...(admin?[]:[u.id]),...(filter==='all'?[]:[filter])];
 const {results}=await env.DB.prepare(`SELECT ${cols}${admin?',u.name AS nickname,c.user_id AS profile_id':''} FROM commissions c${admin?' JOIN users u ON u.id=c.user_id':''}${where.length?' WHERE '+where.join(' AND '):''} ORDER BY c.updated_at DESC,MAX(c.last_owner_message,c.last_admin_message) DESC,c.id DESC LIMIT ? OFFSET ?`).bind(...args,PAGE_SIZE+1,(page-1)*PAGE_SIZE).all();
 const avatars=admin?await avatarMap(env,results.slice(0,PAGE_SIZE).map(r=>r.profile_id)):new Map();
 return json({tickets:results.slice(0,PAGE_SIZE).map(row=>present(row,admin,avatars)),hasMore:results.length>PAGE_SIZE,page});
}
async function readBoundedJson(request){
 if(!(request.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return {response:json({error:'请求格式不正确。'},400)};
 const tooLarge=()=>({response:json({error:'来信内容过长，请缩短后重试。'},413)});
 if(Number(request.headers.get('content-length'))>BODY_LIMIT)return tooLarge();
 if(!request.body)return {response:json({error:'请求格式不正确。'},400)};
 try{
  const reader=request.body.getReader(), decoder=new TextDecoder();
  let text='',size=0;
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>BODY_LIMIT){try{await reader.cancel()}catch{}return tooLarge();}text+=decoder.decode(value,{stream:true});}
  text+=decoder.decode();
  const result=JSON.parse(text);
  if(result&&typeof result==='object'&&!Array.isArray(result))return {data:result};
 }catch{}
 return {response:json({error:'请求格式不正确。'},400)};
}
async function post({request,env}){
 if(!sameOrigin(request))return json({error:'请求来源不合法。'},403);
 const parsed=await readBoundedJson(request);
 if(parsed.response)return parsed.response;
 const data=parsed.data;
 const admin=data.admin===true;
 const {u,response}=await identity(env,request,admin);
 if(response)return response;
 if(data.userId!==u.id)return json({error:'登录状态已变化，请重新确认。',reason:'identity_changed'},409);
 const action=data.action;
 if(action==='create'){
  if(admin)return json({error:'请从个人委托箱提交来信。'},400);
  if(!CATEGORIES.has(data.category))return json({field:'category',error:'请选择来信类型。'},400);
  if(invalid(data.title,100))return json({field:'title',error:'请填写 1–100 字的标题。'},400);
  if(invalid(data.body,4000))return json({field:'body',error:'请填写 1–4000 字的正文。'},400);
  if(!await rateLimit(env,'commissions/create',String(u.id),20,86400))return json({error:'今日提交的委托较多，可在已有委托中补充，明天再写新的来信。'},429);
  const id=rand(16);
  await env.DB.batch([
   env.DB.prepare('INSERT INTO commissions(id,user_id,category,title) VALUES (?,?,?,?)').bind(id,u.id,data.category,data.title.trim()),
   env.DB.prepare("INSERT INTO commission_messages(commission_id,sender_role,body) VALUES (?,'owner',?)").bind(id,data.body.trim())
  ]);
  return json({ok:true,id},201);
 }
 if(!TICKET_ID.test(typeof data.id==='string'?data.id:''))return json(ERR_NOT_FOUND,404);
 const id=data.id, ticket=await accessQuery(env,id,u,admin).first();
 if(!ticket)return json(ERR_NOT_FOUND,404);
 const scope=admin?'':' AND user_id=?', scopeValues=admin?[]:[u.id];
 if(action==='read'){
  // A client may acknowledge only a message it could already access. Clamp to
  // the incoming marker it actually saw so a concurrently arriving reply stays unread.
  if(!Number.isSafeInteger(data.through)||data.through<0)return json({error:'已读位置无效。'},400);
  const incoming=admin?ticket.last_owner_message:ticket.last_admin_message;
  const field=admin?'admin_read_through':'owner_read_through';
  await env.DB.prepare(`UPDATE commissions SET ${field}=MAX(${field},?) WHERE id=?${scope}`).bind(Math.min(data.through,incoming),id,...scopeValues).run();
  return json({ok:true});
 }
 if(action==='reply'){
  if(invalid(data.body,4000))return json({field:'body',error:'请填写 1–4000 字的回复。'},400);
  if(!['pending','replied'].includes(ticket.status))return json(ERR_STATUS,409);
  if(!await rateLimit(env,`commissions/reply/${admin?'admin':'owner'}`,String(u.id),120,3600))return json({error:'这小时的回复较多，请稍后再试。'},429);
  // Re-check openness atomically with message insertion; the trigger advances
  // status/markers. A simultaneous close/withdraw/spam wins when it runs first.
  const mutation=env.DB.prepare(`INSERT INTO commission_messages(commission_id,sender_role,body)
    SELECT id,?,? FROM commissions WHERE id=? AND status IN ('pending','replied')${scope}`).bind(admin?'admin':'owner',data.body.trim(),id,...scopeValues);
  const r=admin?await auditMutation(env,u.id,mutation,'commission.moderated','reply'):await mutation.run();
  return hasChanges(r)?json({ok:true}):json(ERR_STATUS,409);
 }
 if(action==='withdraw'){
  if(admin)return json({error:'仅委托人可撤回。'},403);
  const r=await env.DB.prepare("UPDATE commissions SET status='withdrawn',updated_at=unixepoch() WHERE id=? AND user_id=? AND status='pending' AND last_admin_message=0").bind(id,u.id).run();
  return hasChanges(r)?json({ok:true}):json({error:'站长已处理或委托已关闭，不能撤回。'},409);
 }
 if(action==='status'){
  const next=data.status;
  const allowed=admin?{resolved:['pending','replied'],pending:['resolved','spam'],spam:['pending','replied','resolved']}:{resolved:['pending','replied'],pending:['resolved']};
  const from=typeof next==='string'&&Object.hasOwn(allowed,next)?allowed[next]:null;
  if(!from)return json({error:'您无权设置该状态。'},403);
  if(!from.includes(ticket.status))return json(ERR_STATUS,409);
  if(!await rateLimit(env,`commissions/status/${admin?'admin':'owner'}`,String(u.id),120,3600))return json({error:'操作较频繁，请稍后再试。'},429);
  const mutation=env.DB.prepare(`UPDATE commissions SET status=?,updated_at=unixepoch() WHERE id=? AND status IN (${from.map(()=>'?').join(',')})${scope}`).bind(next,id,...from,...scopeValues);
  const r=admin?await auditMutation(env,u.id,mutation,'commission.moderated','status:'+next):await mutation.run();
  return hasChanges(r)?json({ok:true}):json(ERR_STATUS,409);
 }
 return json({error:'未知操作。'},400);
}
export async function onRequestGet(ctx){try{return await get(ctx)}catch(e){console.error('commissions GET failed');return json({error:'委托箱暂时无法读取，请稍后重试。'},503)}}
export async function onRequestPost(ctx){try{return await post(ctx)}catch(e){console.error('commissions POST failed');return json({error:'操作暂时无法确认，请刷新查看是否成功后再试。'},503)}}
