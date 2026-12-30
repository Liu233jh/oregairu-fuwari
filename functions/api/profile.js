import {json,currentUser,sameOrigin,rand} from './_lib.js';
import {rateLimit} from './_rate.js';
import {avatarFields,profileRow,displayNickname,validateNickname,validAvatarKey,validProfileId,parseCustomImage} from './_profiles.js';
const maxRequest=90*1024;
async function identity(env,request){
 const user=await currentUser(env,request);
 if(!user)return {response:json({error:'请先登录。'},401)};
 const row=await env.DB.prepare('SELECT email_verified FROM users WHERE id=?').bind(user.id).first();
 if(row?.email_verified!==1)return {response:json({error:'请先验证邮箱。'},403)};
 return {user};
}
function payload(user,profile){
 return {user:{...user,nickname:displayNickname(user.nickname),...avatarFields(user.id,profile.row)},profileAvailable:profile.available};
}
async function boundedJson(req){
 if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return {response:json({error:'请求格式不正确。'},400)};
 const tooBig=()=>({response:json({field:'avatar',error:'头像超过 60 KiB，请重新选择。'},413)});
 if(Number(req.headers.get('content-length'))>maxRequest)return tooBig();
 if(!req.body)return {response:json({error:'请求格式不正确。'},400)};
 try{
  const reader=req.body.getReader(), decoder=new TextDecoder();
  let size=0,text='';
  while(true){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>maxRequest){try{await reader.cancel()}catch{}return tooBig()}
   text+=decoder.decode(value,{stream:true});
  }
  const obj=JSON.parse(text+decoder.decode());
  if(obj&&typeof obj==='object'&&!Array.isArray(obj))return {data:obj};
 }catch{}
 return {response:json({error:'请求格式不正确。'},400)};
}
async function get({request,env}){
 const {user,response}=await identity(env,request);if(response)return response;
 return json(payload(user,await profileRow(env,user.id)));
}
async function post({request,env}){
 if(!sameOrigin(request))return json({error:'请求来源不合法。'},403);
 const {user,response}=await identity(env,request);if(response)return response;
 const parsed=await boundedJson(request);if(parsed.response)return parsed.response;
 const data=parsed.data;
 if(!validProfileId(data.expectedUserId)||data.expectedUserId!==user.id)
  return json({error:'当前登录账号已变化，请重新打开资料设置。'},409);
 const profile=await profileRow(env,user.id);
 if(!profile.available)return json({error:'资料设置暂未就绪，昵称和头像均未更改。'},503);
 let nickname=validateNickname(data.nickname);
 // Legacy names are not rewritten merely for an avatar change. In particular
 // if a sanitized legacy display alias is unchanged, preserve the stored name.
 const preserve=typeof data.nickname==='string'&&data.nickname===displayNickname(user.nickname);
 if(preserve)nickname=user.nickname??null;
 if(!preserve&&(nickname===null||nickname===undefined))return json({field:'nickname',error:'昵称需要 2–20 字，不能包含邮箱、链接、控制字符或站长/管理员等身份名称。'},400);
 const key=data.avatarKey;
 if(!validAvatarKey(key))return json({field:'avatar',error:'请选择预设头像或有效的自定义图片。'},400);
 let bytes=null;
 if(Object.hasOwn(data,'customImage')){
  if(key!=='custom'||!(bytes=parseCustomImage(data.customImage)))return json({field:'avatar',error:'请上传 192×192 且不超过 60 KiB 的 WebP 静态头像。'},400);
 }else if(key==='custom'&&profile.row?.avatar_key!=='custom')return json({field:'avatar',error:'还没有自定义头像，请选择一张图片。'},400);
 if(!await rateLimit(env,'member-profile-update',String(user.id),24,3600))return json({error:'资料修改较频繁，请稍后再试。'},429);
 if(key==='custom'&&!bytes){
  // Guard against another device deleting or replacing the current custom image.
  const changed=await env.DB.prepare("UPDATE users SET name=? WHERE id=? AND email_verified=1 AND EXISTS(SELECT 1 FROM member_profiles p WHERE p.user_id=users.id AND p.avatar_key='custom' AND p.avatar_version=?)").bind(nickname,user.id,profile.row.avatar_version).run();
  if(!changed.meta?.changes)return json({error:'头像或账号状态已变化，请重新打开资料设置。'},409);
 }else{
  const version=bytes?rand(16):null, blob=bytes?bytes.buffer:null;
  const results=await env.DB.batch([
   env.DB.prepare('UPDATE users SET name=? WHERE id=? AND email_verified=1').bind(nickname,user.id),
   env.DB.prepare(`INSERT INTO member_profiles(user_id,avatar_key,avatar_version,avatar_blob)
    SELECT id,?,?,? FROM users WHERE id=? AND email_verified=1
    ON CONFLICT(user_id) DO UPDATE SET avatar_key=excluded.avatar_key,avatar_version=excluded.avatar_version,avatar_blob=excluded.avatar_blob,updated_at=datetime('now')`).bind(key,version,blob,user.id)
  ]);
  if(!results[0]?.meta?.changes||!results[1]?.meta?.changes)return json({error:'账号状态已变化，请重新打开资料设置。'},409);
 }
 const updated=await currentUser(env,request);if(!updated)return json({error:'登录状态已变化，请重新登录。'},401);
 const row=await profileRow(env,updated.id);
 return json(payload(updated,row));
}
export async function onRequestGet(ctx){
 try{return await get(ctx)}catch{return json({error:'个人资料暂时无法读取，请稍后重试。'},503)}
}
export async function onRequestPost(ctx){
 try{return await post(ctx)}catch{return json({error:'暂时无法确认资料保存结果，请刷新查看后重试。'},503)}
}
