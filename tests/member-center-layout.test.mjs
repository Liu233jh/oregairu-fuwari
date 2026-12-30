import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const component=read('src/components/ProfileCenter.svelte');
test('member center occupies the same site-width as exhibit pages without a residual sidebar column',()=>{
 const page=read('src/pages/me.astro');
 assert.match(page,/<MainGridLayout exhibit=\{true\}/);
 assert.match(page,/max-w-\[75rem\]/);
 assert.doesNotMatch(page,/58rem/);
 assert.match(component,/class="card-base member-masthead" aria-label="会员资料"/);
 assert.match(component,/id="member-correspondence">部室通信/);
 assert.match(component,/id="member-activities">我的活动记录/);
 assert.match(component,/grid-template-columns:minmax\(15rem,\.82fr\) minmax\(0,2\.18fr\)/);
 assert.match(component,/@media\(max-width:850px\)\{[\s\S]*?\.member-workbench\{grid-template-columns:minmax\(0,1fr\)/);
});
test('account identity, keyed editor and password action share a heading; expanded editor spans the entire row',()=>{
 assert.equal((component.match(/<ProfileEditor \{user\}\/>/g)||[]).length,1);
 assert.match(component,/\{#key user.id\}<ProfileEditor \{user\}\/>\{\/key\}/);
 assert.match(component,/MemberAvatar avatarUrl=\{user.avatarUrl\} nickname=\{user.nickname\}/);
 assert.match(component,/user.role==='admin'/);
 assert.match(component,/class="member-email" title=\{user.email\}>\{user.email\}/);
 assert.match(component,/CustomEvent\('oregairu:password-reset'\)/);
 assert.match(component,/:global\(\.profile-editor\)\{display:contents\}/);
 assert.match(component,/:global\(\.editor-paper\)\{grid-column:1\/-1;grid-row:2/);
 assert.match(component,/@media\(max-width:640px\)\{[\s\S]*?:global\(\.editor-paper\)\{grid-row:3\}/);
});
test('all four record states remain accessible and private activity behavior stays intact',()=>{
 for(const tab of ['comments','likes','favorites','quotes']){
  assert.match(component,new RegExp("aria-pressed=\\{tab==='"+tab+"'\\}"));
  assert.match(component,new RegExp("selectTab\\('"+tab+"'\\)"));
 }
 assert.match(component,/quoteLoading\|\|\(quoteIds.length&&!quoteLoaded\)/);
 assert.match(component,/removeArchived\(q.id\)/);
 assert.match(component,/互动记录暂时无法读取/);
 assert.match(component,/个人中心暂时无法读取/);
 assert.match(component,/游客模式/);
 assert.match(component,/class="profile-identity"/);
 assert.match(component,/loadQuotes\(epoch/);
 assert.match(component,/oregairu:profile/);
 assert.doesNotMatch(component,/localStorage\.(getItem|setItem)/);
});
