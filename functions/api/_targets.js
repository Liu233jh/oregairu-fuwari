import {validPostSlug} from './_post-ids.js';
// Share a bound predicate for standalone and transactional publication checks.
// SQL is generated only from these constants; user-supplied slugs are bound.
export function publicTargetPredicate(slug){
 if(typeof slug!=='string'||slug.length<1||slug.length>128)return {sql:'0',args:[],lookup:false};
 if(slug.startsWith('article:')){
  const key=slug.slice(8);
  if(!/^[a-z0-9\u4e00-\u9fa5-]{1,120}$/.test(key))return {sql:'0',args:[],lookup:false};
  return {sql:"EXISTS(SELECT 1 FROM articles WHERE slug=? AND status='published')",args:[key],lookup:true};
 }
 return {sql:validPostSlug(slug)?'1':'0',args:[],lookup:false};
}
export async function publicTarget(env,slug){
 const target=publicTargetPredicate(slug);
 if(!target.lookup)return target.sql==='1';
 return !!(await env.DB.prepare('SELECT '+target.sql+' AS valid').bind(...target.args).first())?.valid;
}
