import {escapeHtml} from './quote-highlight.ts';

export interface OnlineSearchResult {
 url:string;
 meta:{title:string};
 excerpt:string;
 source:'online';
}

export async function searchOnlineArticles(
 query:string,
 signal:AbortSignal,
 siteUrl:(path:string)=>string,
):Promise<OnlineSearchResult[]> {
 // No browser cache: an article changed back to draft must not be rediscovered.
 const response=await fetch(siteUrl('/api/search-articles?q='+encodeURIComponent(query)),{
  signal,cache:'no-store',credentials:'omit',
 });
 if(!response.ok)throw new Error('Online article search unavailable');
 const data=await response.json();
 if(!Array.isArray(data.items))throw new Error('Invalid article search response');
 return data.items.filter((item:unknown):item is {slug:string,title:string,excerpt:string}=>{
  if(!item||typeof item!=='object')return false;
  const row=item as Record<string,unknown>;
  return typeof row.slug==='string'&&row.slug.length>0&&row.slug.length<=120&&typeof row.title==='string'&&typeof row.excerpt==='string';
 }).slice(0,8).map(row=>({
  url:siteUrl('/articles/?slug='+encodeURIComponent(row.slug)),
  meta:{title:row.title},
  // Search.svelte renders excerpts via {@html}; escape all publisher text.
  excerpt:escapeHtml(row.excerpt.replace(/\s+/g,' ').trim()),
  source:'online',
 }));
}
