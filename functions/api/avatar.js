import {validProfileId,validVersion,blobBytes,validWebP} from './_profiles.js';
const headers={'content-type':'image/webp','cache-control':'no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'};
const missing=()=>new Response(null,{status:404,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export async function onRequestGet({request,env}){
 const p=new URL(request.url).searchParams, raw=p.get('id'), id=Number(raw),version=p.get('v');
 if(!raw||!/^\d{1,15}$/.test(raw)||!validProfileId(id)||!validVersion(version))return missing();
 try{
  // Old URLs stop serving bytes as soon as the user changes/removes a photo.
  const row=await env.DB.prepare("SELECT p.avatar_blob FROM member_profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=? AND u.email_verified=1 AND p.avatar_key='custom' AND p.avatar_version=?").bind(id,version).first();
  const bytes=blobBytes(row?.avatar_blob);
  if(!validWebP(bytes))return missing();
  return new Response(bytes,{headers:{...headers,'content-length':String(bytes.length)}});
 }catch{return missing()}
}
