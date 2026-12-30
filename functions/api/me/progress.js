import {json,sameOrigin,readJson} from '../_lib.js';
import {interactionActor,interactionSession} from '../_public-interaction.js';
import {publicTargetPredicate} from '../_targets.js';
const keys=new Set([...Array.from({length:3},(_,i)=>Array.from({length:i===2?12:13},(_,j)=>`s${i+1}-${j+1}`)).flat(),'ova1','ova2','ova3',...['1','2','3','4','5','6','6.5','7','7.5','8','9','10','10.5','11','12','13','14','14.5'].map(v=>'v-'+v)]);
const unavailable=()=>json({error:'同步服务暂不可用，请稍后重试。'},503);
const guest=()=>json({userId:null,enabled:false,checked:[],reading:[]},401);
const changed=()=>json({error:'登录状态已变化，请重新加载。'},409);
const invalid=()=>json({error:'进度参数无效。'},400);
const actor=async (env,hash)=>env.DB.prepare(interactionActor(hash).sql).bind(hash).first();
const parse=v=>{try{return JSON.parse(v||'[]')}catch{return []}};
async function state(env,id){
 const row=await env.DB.prepare('SELECT * FROM member_progress WHERE user_id=?').bind(id).first();
 return {userId:id,enabled:row?.enabled===1,revision:row?.revision??0,checked:parse(row?.checked),reading:parse(row?.reading)};
}
// Batch online publication checks into a single bounded query. Never return an
// unpublished article as a private reading shortcut, even when it was read earlier.
async function visibleReading(env,rows){
 const candidates=rows.map(r=>({r,p:publicTargetPredicate(r.slug)}));
 const online=[...new Set(candidates.filter(x=>x.p.lookup).map(x=>x.p.args[0]))];
 let allowed=new Set();
 if(online.length){const v=await env.DB.prepare("SELECT slug FROM articles WHERE status='published' AND slug IN ("+online.map(()=>"?").join(",")+")").bind(...online).all();allowed=new Set(v.results.map(r=>r.slug));}
 return candidates.filter(x=>x.p.lookup?allowed.has(x.p.args[0]):x.p.sql==='1').map(x=>x.r);
}
async function visible(env,s){
 const reading=await visibleReading(env,s.reading);
 return {...s,reading};
}
export async function onRequestGet({request,env}){
 const hash=await interactionSession(request);if(!hash)return guest();
 try{const a=await actor(env,hash);if(!a)return guest();return json(await visible(env,await state(env,a.id)))}catch{return unavailable()}
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'请求来源无效。'},403);
 const hash=await interactionSession(request);if(!hash)return guest();
 const d=await readJson(request,16384);if(!d||!Number.isSafeInteger(d.userId))return invalid();
 try{
  const a=await actor(env,hash);if(!a)return guest();if(a.id!==d.userId)return changed();
  const action=d.action;
  const checked=Array.isArray(d.checked)&&d.checked.length<=59&&d.checked.every(k=>keys.has(k));
  if(!['enable','disable','set','reading','remove-reading'].includes(action))return invalid();
  if(action==='set'&&(!checked||typeof d.active!=='boolean'))return invalid();
  if(action==='enable'&&(!checked||!Array.isArray(d.reading)||d.reading.length>30))return invalid();
  let readings=action==='enable'?d.reading:action==='reading'?[d]:[];
  for(const r of readings){if(!r||typeof r.slug!=='string'||r.slug.length>128||!Number.isInteger(r.percent)||r.percent<1||r.percent>100)return invalid()}
  readings=await visibleReading(env,readings);if(action==='reading'&&!readings.length)return invalid();
  if(action==='remove-reading'&&(typeof d.slug!=='string'||d.slug.length>128))return invalid();
  // Read/modify/compare-and-swap, scoped to a valid session for *each* write.
  // Rebase only the explicit operation; never replace a stale client's snapshot.
  const gate="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND u.id=? AND s.expires_at>datetime('now'))";
  for(let attempt=0;attempt<5;attempt++){
   const s=await state(env,a.id);
   if(!s.enabled&&!['enable','disable'].includes(action))return json({error:'尚未开启账号同步。'},409);
   const next=new Set(s.checked);let reading=s.reading;
   if(action==='enable'||action==='set')for(const k of d.checked)action==='enable'||d.active?next.add(k):next.delete(k);
   if(action==='disable'){next.clear();reading=[]}
   if(action==='remove-reading')reading=reading.filter(r=>r.slug!==d.slug);
   for(const r of readings){const prev=reading.find(x=>x.slug===r.slug);reading=[{slug:r.slug,percent:Math.max(r.percent,prev?.percent||0),updatedAt:new Date().toISOString()},...reading.filter(x=>x.slug!==r.slug)].slice(0,30)}
   const enabled=action==='disable'?0:1;
   const r=await env.DB.prepare(`INSERT INTO member_progress(user_id,enabled,revision,checked,reading)
    SELECT ?,?,1,?,? WHERE ${gate}
    ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,revision=member_progress.revision+1,checked=excluded.checked,reading=excluded.reading
    WHERE member_progress.revision=?`).bind(a.id,enabled,JSON.stringify([...next]),JSON.stringify(reading),hash,a.id,s.revision).run();
   if(r.meta?.changes===1)return json(await visible(env,{userId:a.id,enabled:!!enabled,revision:s.revision+1,checked:[...next],reading}));
   if(!(await actor(env,hash)))return guest();
  }
  return json({error:'另一设备正在更新，请重试。'},409);
 }catch{return unavailable()}
}
