import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('club correspondence has separate public and private destinations',()=>{
 const page=read('src/pages/club.astro'), entry=read('src/components/ClubCorrespondence.astro');
 assert.match(page,/<ClubCorrespondence\s*\/>/);
 assert.match(entry,/\/guestbook\//); assert.match(entry,/\/commissions\//);
 assert.match(entry,/所有人可读/);assert.match(entry,/仅你与站长/);
});
test('profile and admin summaries are optional and separate',()=>{
 const p=read('src/components/ProfileCenter.svelte'), a=read('src/components/AdminPanel.svelte');
 assert.match(p,/\/guestbook\/\?view=mine/);assert.match(p,/\/commissions\?summary=1/);assert.match(p,/epoch===loadEpoch&&user/);
 assert.match(a,/\/admin\/commissions\//);assert.match(a,/\/guestbook\/\?view=reports/);assert.match(a,/summary=1&admin=1/);assert.match(a,/id===epoch&&user\?\.role==='admin'/);
});
