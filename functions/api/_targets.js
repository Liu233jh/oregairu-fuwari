import {validPostSlug} from './_post-ids.js';
// Preserve static post IDs; online content uses an explicit namespace.
export async function publicTarget(env, slug) {
  if (typeof slug !== 'string' || slug.length < 1 || slug.length > 128) return false;
  if (slug.startsWith('article:')) {
    const key = slug.slice(8);
    if (!/^[a-z0-9\u4e00-\u9fa5-]{1,120}$/.test(key)) return false;
    return !!await env.DB.prepare("SELECT 1 FROM articles WHERE slug=? AND status='published'").bind(key).first();
  }
  return validPostSlug(slug);
}
