import{json,sha256}from'./_lib.js';
// Public snapshots can be revalidated by already-open pages without repeatedly
// transferring unchanged articles. No private data or user-dependent cache.
async function snapshot(request,data){
 const revision=await sha256(JSON.stringify(data)),tag='"'+revision+'"';
 const headers={'x-article-revision':revision,etag:tag,'cache-control':'no-store, private','x-content-type-options':'nosniff'};
 if(request.headers.get('if-none-match')===tag)return new Response(null,{status:304,headers});
 // Some reverse proxies strip ETag. An opaque snapshot revision provides
 // a portable fallback; a tiny acknowledgement avoids sending unchanged data.
 if(new URL(request.url).searchParams.get('revision')===revision)return json({unchanged:true,revision},200,headers);
 return json({...data,revision},200,headers);
}
export async function onRequestGet({request,env}){
 const slug=new URL(request.url).searchParams.get('slug');
 try{
  if(slug){const a=await env.DB.prepare("SELECT * FROM articles WHERE slug=? AND status='published'").bind(slug).first();return a?await snapshot(request,{article:a}):json({error:'not found'},404)}
  const{results}=await env.DB.prepare("SELECT slug,title,description,tags,created_at FROM articles WHERE status='published' ORDER BY created_at DESC,id DESC LIMIT 100").all();
  return await snapshot(request,{articles:results});
 }catch{return json({error:'在线文章暂时无法读取'},503)}
}
