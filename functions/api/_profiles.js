import {cookie,sha256,currentUser,effectiveUser} from './_lib.js';
import {sessionAuthority} from './_session-security.js';
export const AVATAR_KEYS = Object.freeze([
 'club','yukino','yui','iroha','hachiman','komachi','hiratsuka','haruno','hayama','totsuka','miura','ebina','kawasaki',
]);
const presetSet=new Set(AVATAR_KEYS);
export const MAX_AVATAR_BYTES=60*1024;
export const AVATAR_SIDE=192;
export const validAvatarKey=key=>key==='custom'||presetSet.has(key);
export const validProfileId=id=>Number.isSafeInteger(id)&&id>0;
export const validVersion=version=>typeof version==='string'&&/^[a-f0-9]{32}$/.test(version);
function reserved(name){
 // NFKC folds common full-width lookalikes, strips separators used to evade
 // the distinction between a display nickname and an official role badge.
 const normal=name.normalize('NFKC').toLowerCase();
 const plain=normal.replace(/[^\p{L}\p{N}]/gu,'');
 if(/(?:管理员|管理員|站长|站長|站方|官方|客服|网站维护|網站維護|版主|系统通知|系統通知)/.test(plain))return true;
 // Do not accidentally reject ordinary words such as badminton.
 const role='admin(?:istrator)?|moderator|webmaster|systemmessage|official|staff|support';
 return new RegExp('(?:^|[^\\p{L}\\p{N}])(?:'+role+')(?:$|[^\\p{L}\\p{N}])','u').test(normal)
  ||new RegExp('^(?:site|web|club|system)?(?:'+role+')(?:team|staff|\\d+)?$','u').test(plain);
}
function unsafe(name){
 const normal=name.normalize('NFKC');
 return /[@<>\\/\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(normal.replace(/\u200d/gu,''))||/https?:|www\./iu.test(normal)||reserved(normal);
}
function visibleCount(name){
 try{return Array.from(new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(name)).length}
 catch{return Array.from(name).length}
}
export function validateNickname(value){
 if(typeof value!=='string'||value.length>160)return null;
 const name=value.normalize('NFC').trim();
 if(new TextEncoder().encode(name).length>200||unsafe(name))return null;
 const len=visibleCount(name);
 // At least one letter, digit or visible symbol; avoid all-formatting aliases.
 if(len<2||len>20||!/[\p{L}\p{N}\p{S}]/u.test(name))return null;
 return name;
}
export function displayNickname(value){
 // Existing aliases need not be modified in storage. Legacy one-character
 // names remain visible, but accidental full emails or role claims do not.
 if(typeof value!=='string'||value.length>160)return '部室成员';
 const name=value.normalize('NFC').trim();
 return name&&!unsafe(name)&&/[\p{L}\p{N}\p{S}]/u.test(name)&&visibleCount(name)<=40?name:'部室成员';
}
export function avatarFields(id,row){
 const key=row?.avatar_key, version=row?.avatar_version;
 if(key==='custom'&&validProfileId(id)&&validVersion(version))
  return {avatarKey:'custom',avatarUrl:'/api/avatar?id='+id+'&v='+version,customAvatar:true};
 const avatarKey=presetSet.has(key)?key:'club';
 return {avatarKey,avatarUrl:'/avatars/'+(avatarKey==='haruno'?'haruno-v3':avatarKey)+'.webp',customAvatar:false};
}
export async function profileRow(env,id){
 try{return {available:true,row:await env.DB.prepare('SELECT avatar_key,avatar_version FROM member_profiles WHERE user_id=?').bind(id).first()}}
 catch{return {available:false,row:null}}
}
// Authenticate and fetch the small profile metadata in the same D1 round-trip.
export async function memberFromRow(env,row){
 if(!row)return null;
 const {avatar_key,avatar_version,email_verified,session_hash,...user}=row;
 const sessionUser=await sessionAuthority(env,effectiveUser(env,user),session_hash,email_verified);
 return {...sessionUser,nickname:displayNickname(user.nickname),...avatarFields(user.id,{avatar_key,avatar_version}),profileEditable:email_verified===1};
}
export const MEMBER_SESSION_SQL="SELECT u.id,u.email,u.name AS nickname,u.role,u.email_verified,p.avatar_key,p.avatar_version,s.id AS session_hash FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN member_profiles p ON p.user_id=u.id WHERE s.id=? AND s.expires_at>datetime('now')";
export async function currentMember(env,request){
 const token=cookie(request,'session');
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 try{
  const row=await env.DB.prepare(MEMBER_SESSION_SQL).bind(await sha256(token)).first();
  return await memberFromRow(env,row);
 }catch{
  // Older deployments without the additive profile migration remain readable.
  return enrichUser(env,await currentUser(env,request));
 }
}
export async function enrichUser(env,user){
 if(!user)return null;
 const {row}=await profileRow(env,user.id);
 return {...user,nickname:displayNickname(user.nickname),...avatarFields(user.id,row)};
}
export async function avatarMap(env,ids){
 const map=new Map(), unique=[...new Set(ids.filter(validProfileId))];
 try {
  for(let offset=0;offset<unique.length;offset+=80){
   const chunk=unique.slice(offset,offset+80);
   const {results}=await env.DB.prepare('SELECT user_id,avatar_key,avatar_version FROM member_profiles WHERE user_id IN ('+chunk.map(()=>'?').join(',')+')').bind(...chunk).all();
   for(const row of results||[])map.set(row.user_id,avatarFields(row.user_id,row));
  }
 }catch{/* Additive migration may not yet exist on older deployments. */}
 return map;
}
const ascii=(a,o,s)=>[...s].every((c,i)=>a[o+i]===c.charCodeAt(0));
const le32=(a,i)=>(a[i]+a[i+1]*256+a[i+2]*65536+a[i+3]*16777216)>>>0;
const le16=(a,i)=>a[i]+a[i+1]*256;
// Strictly one VP8 or VP8L chunk. No extended headers, animations, alpha
// container, ICC profile, EXIF, XMP, trailing bytes, or arbitrary URL payloads.
// The browser flattens/normalizes uploads on a 192px canvas before transmission.
export function validWebP(a){
 if(!(a instanceof Uint8Array)||a.length<26||a.length>MAX_AVATAR_BYTES)return false;
 if(!ascii(a,0,'RIFF')||le32(a,4)!==a.length-8||!ascii(a,8,'WEBP'))return false;
 const size=le32(a,16),pad=size&1;
 if(size<5||20+size+pad!==a.length||(pad&&a.at(-1)!==0))return false;
 let width,height;
 if(ascii(a,12,'VP8 ')){
  if(size<10||(a[20]&1)!==0||!ascii(a,23,'\x9d\x01\x2a'))return false;
  const w=le16(a,26),h=le16(a,28);
  if((w>>>14)!==0||(h>>>14)!==0)return false;
  width=w&0x3fff;height=h&0x3fff;
  // Frame tag provides the byte length of the first partition.
  const partition=(a[20]+a[21]*256+a[22]*65536)>>>5;
  if(partition<1||partition+10>size)return false;
 }else if(ascii(a,12,'VP8L')){
  if(size<6||a[20]!==0x2f)return false;
  const bits=le32(a,21);if((bits>>>29)!==0)return false;
  width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;
 }else return false;
 return width===AVATAR_SIDE&&height===AVATAR_SIDE;
}
export function parseCustomImage(value){
 if(typeof value!=='string'||value.length>Math.ceil(MAX_AVATAR_BYTES/3)*4+23)return null;
 const match=/^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match||match[1].length%4!==0)return null;
 try{
  const bytes=Uint8Array.from(atob(match[1]),c=>c.charCodeAt(0));
  if(btoa(String.fromCharCode(...bytes))!==match[1])return null;
  return validWebP(bytes)?bytes:null;
 }catch{return null}
}
export function blobBytes(value){
 if(value instanceof Uint8Array)return value;
 if(value instanceof ArrayBuffer)return new Uint8Array(value);
 if(Array.isArray(value)&&value.every(n=>Number.isInteger(n)&&n>=0&&n<=255))return Uint8Array.from(value);
 return null;
}
