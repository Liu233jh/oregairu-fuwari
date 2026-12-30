import {json,configuredSecret,rand} from './_lib.js';
const HOUR=3600000, DAY=24*HOUR;
const source='Cloudflare Web Analytics';
const hostFor=request=>{
 const h=new URL(request.url).hostname;
 return h==='www.oregairu.top'?'oregairu.top':h==='oregairu.top'||h==='preview.oregairu.top'?h:null;
};
export async function queryTraffic(env,host,now,fetcher=fetch){
 if(!/^[a-f0-9]{32}$/i.test(env.CF_ANALYTICS_ACCOUNT||'')||!['oregairu.top','preview.oregairu.top'].includes(host))throw Error('unconfigured');
 const end=new Date(now).toISOString().slice(0,19)+'Z',start=new Date(now-30*DAY).toISOString().slice(0,19)+'Z';
 const hosts=host==='oregairu.top'?['oregairu.top','www.oregairu.top']:[host];
 const query='query { viewer { accounts(filter:{accountTag:"'+env.CF_ANALYTICS_ACCOUNT+'"}) { '+hosts.map((h,i)=>'h'+i+': rumPageloadEventsAdaptiveGroups(filter:{requestHost:"'+h+'",datetime_geq:"'+start+'",datetime_leq:"'+end+'",bot:0},limit:1,orderBy:[count_DESC]) { count sum { visits } }').join(' ')+' } } }';
 const r=await fetcher('https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'content-type':'application/json'},body:JSON.stringify({query}),signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw Error('analytics unavailable');
 const d=await r.json(),a=d?.data?.viewer?.accounts;
 if(d.errors?.length||!Array.isArray(a)||a.length!==1)throw Error('analytics unavailable');
 let pageviews=0,visits=0;
 for(let i=0;i<hosts.length;i++){
  const groups=a[0]['h'+i];if(!Array.isArray(groups)||groups.length>1)throw Error('invalid analytics');
  if(!groups.length)continue;
  const p=groups[0].count,v=groups[0].sum?.visits;
  if(!Number.isSafeInteger(p)||p<0||!Number.isSafeInteger(v)||v<0)throw Error('invalid analytics');
  pageviews+=p;visits+=v;
 }
 return {pageviews,visits,windowStart:start,windowEnd:end};
}
const publicRow=(row,now)=>row?.updated_at&&Number.isSafeInteger(row.pageviews)&&Number.isSafeInteger(row.visits)?{status:now-row.updated_at>2*HOUR?'stale':'ready',pageviews:row.pageviews,visits:row.visits,windowStart:row.window_start,windowEnd:row.window_end,updatedAt:new Date(row.updated_at).toISOString(),source}:null;
export async function onRequestGet({request,env,waitUntil}){
 const host=hostFor(request);
 if(!host||!configuredSecret(env.CF_ANALYTICS_TOKEN)||! /^[a-f0-9]{32}$/i.test(env.CF_ANALYTICS_ACCOUNT||''))return json({status:'unconfigured',source});
 const now=Date.now(),db=env.DB;
 const read=()=>db.prepare('SELECT * FROM site_stats_snapshot WHERE host=?').bind(host).first();
 try{
  let row=await read(),snapshot=publicRow(row,now);
  if(row?.refresh_after>now)return json(snapshot||{status:'pending',source});
  if(!row)await db.prepare('INSERT OR IGNORE INTO site_stats_snapshot(host) VALUES(?)').bind(host).run();
  const nonce=rand(16);
  const claim=await db.prepare('UPDATE site_stats_snapshot SET refresh_after=?,refresh_nonce=? WHERE host=? AND refresh_after<=?').bind(now+HOUR,nonce,host,now).run();
  if(claim.meta?.changes!==1)return json(snapshot||publicRow(await read(),now)||{status:'pending',source});
  const refresh=async()=>{
   try{
    const m=await queryTraffic(env,host,now);
    await db.prepare('UPDATE site_stats_snapshot SET pageviews=?,visits=?,window_start=?,window_end=?,updated_at=?,refresh_after=?,refresh_nonce=NULL WHERE host=? AND refresh_nonce=?').bind(m.pageviews,m.visits,m.windowStart,m.windowEnd,now,now+HOUR,host,nonce).run();
   }catch{
    await db.prepare('UPDATE site_stats_snapshot SET refresh_after=?,refresh_nonce=NULL WHERE host=? AND refresh_nonce=?').bind(now+5*60000,host,nonce).run().catch(()=>{});
   }
  };
  if(typeof waitUntil==='function'){waitUntil(refresh());return json({...snapshot,status:snapshot?.status||'pending',source,refreshing:true});}
  await refresh();
  return json(publicRow(await read(),now)||{status:'unavailable',source});
 }catch{return json({status:'unavailable',source});}
}
