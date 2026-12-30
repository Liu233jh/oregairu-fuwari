import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('static and online articles place one reaction toolbar before comments and post navigation',()=>{
 const staticPage=file('src/pages/posts/[...slug].astro');
 const online=file('src/components/ArticleView.svelte');
 assert.equal((staticPage.match(/<ArticleActions\b/g)||[]).length,1);
 assert.ok(staticPage.indexOf('<ArticleActions')<staticPage.indexOf('entry.data.nextSlug ?'));
 assert.ok(staticPage.indexOf('<ArticleActions')<staticPage.indexOf('<Comments'));
 assert.equal((online.match(/<ArticleActions\b/g)||[]).length,1);
 assert.ok(online.indexOf('<ArticleActions')<online.indexOf('<Comments'));
 const comments=file('src/components/Comments.svelte');assert.doesNotMatch(comments,/\/api\/react|react\('like'\)|react\('favorite'\)/);
 const actions=file('src/components/LikeButton.svelte');
 assert.match(actions,/toggle\('like'\)/);assert.match(actions,/toggle\('favorite'\)/);
 assert.match(actions,/aria-pressed=\{liked\}/);assert.match(actions,/aria-pressed=\{favorited\}/);
});
