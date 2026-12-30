import {json} from './_lib.js';

const MAX_QUERY_LENGTH = 120;
const LIMIT = 8;

/**
 * Published online text is not in build-time Pagefind. Search D1 at request
 * time so a publish/edit/unpublish takes effect without rebuilding or holding
 * a stale public index. This site's small editorial corpus needs no FTS
 * migration; one bounded query with literal matching works for Chinese too,
 * including two-character names which a trigram index would miss.
 */
export async function onRequestGet({request,env}) {
  const raw = new URL(request.url).searchParams.get('q') || '';
  if(raw.length > MAX_QUERY_LENGTH) return json({error:'搜索词过长'},400);
  const query = raw.trim();
  if(!query) return json({items:[]});
  let terms = [...new Set(query.split(/\s+/))];
  // Bound the SQL expression size, and retain the whole query on long phrases.
  if(terms.length > 8) terms = [query];
  const placeholders = terms.map((_,i)=>'?'+(i+1));
  // Bind every search term; instr searches literally (% and _ are not wildcards).
  const corpus = "lower(coalesce(title,'')||char(10)||coalesce(description,'')||char(10)||coalesce(tags,'')||char(10)||coalesce(content,''))";
  const matches = field=>placeholders.map(p=>`instr(lower(coalesce(${field},'')),lower(${p}))>0`).join(' AND ');
  const where = placeholders.map(p=>`instr(${corpus},lower(${p}))>0`).join(' AND ');
  const metadata = "coalesce(title,'')||char(10)||coalesce(description,'')||char(10)||coalesce(tags,'')";
  const hit = placeholders.map(p=>`nullif(instr(lower(coalesce(content,'')),lower(${p})),0)`).join(',');
  try {
    // Only public records are candidates. The full body is never returned.
    // Rank title/metadata before body, then stable date + slug; retrieve a
    // short body excerpt near a match, not all article content.
    const {results} = await env.DB.prepare(`
      WITH candidates AS (
        SELECT slug,title,description,content,created_at,
          CASE WHEN ${matches('title')} THEN 0 WHEN ${matches(metadata)} THEN 1 ELSE 2 END AS rank,
          coalesce(${hit},0) AS pos
        FROM articles WHERE status='published' AND ${where}
      )
      SELECT slug,title,
        CASE WHEN pos>0 THEN
          (CASE WHEN pos>36 THEN '…' ELSE '' END) ||
          substr(content,max(1,pos-36),180) ||
          (CASE WHEN length(content)>max(1,pos-36)+179 THEN '…' ELSE '' END)
        ELSE substr(coalesce(nullif(description,''),content,''),1,180) END AS excerpt
      FROM candidates
      ORDER BY rank,created_at DESC,slug LIMIT ${LIMIT}
    `).bind(...terms).all();
    return json({items:results});
  } catch {
    return json({error:'在线文章搜索暂时不可用'},503);
  }
}
