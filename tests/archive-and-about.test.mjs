import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archiveYear, archiveFilterEntries, parseArchiveFilters, serializeArchiveFilters, groupArchiveYears, normalizeArchiveTags} from '../src/scripts/archive-index.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const rows=[
 {slug:'season-1',title:'第一季故事',category:'剧情',tags:['导读','动画'],created_at:'2026-09-22',kind:'static',href:'/posts/season-1/'},
 {slug:'core-concepts',title:'核心概念',category:'深度解析',tags:['分析','人物'],created_at:'2026-09-23',kind:'static',href:'/posts/core-concepts/'},
 {slug:'memo',title:'部室通信',category:'',tags:' 动画, 部室, 动画',created_at:Date.parse('2026-12-30T03:00:00Z')/1000,kind:'online',href:'/articles/?slug=memo'},
 {slug:'history',title:'旧笔记',category:'',tags:'',created_at:'2025-12-31',kind:'static',href:'/posts/history/'},
];
test('old archive query URLs retain union-within-tag/category and intersection filter semantics',()=>{
 const f=parseArchiveFilters('?tag=%E5%8A%A8%E7%94%BB&tag=%E4%BA%BA%E7%89%A9&category=%E5%89%A7%E6%83%85&category=%E6%B7%B1%E5%BA%A6%E8%A7%A3%E6%9E%90');
 assert.deepEqual(archiveFilterEntries(rows,f).map(r=>r.slug),['core-concepts','season-1']);
 assert.deepEqual(archiveFilterEntries(rows,parseArchiveFilters('?uncategorized=true')).map(r=>r.slug),['memo','history']);
 assert.deepEqual(parseArchiveFilters(serializeArchiveFilters(f)),f);
 assert.deepEqual(archiveFilterEntries(rows,parseArchiveFilters('?source=online&tag=%E5%8A%A8%E7%94%BB')).map(r=>r.slug),['memo']);
 assert.equal(archiveFilterEntries(rows,parseArchiveFilters('?category=not-present')).length,0);
});
test('publication index groups by normalized actual dates, keyword and publication year',()=>{
 assert.deepEqual(normalizeArchiveTags(rows[2].tags),['动画','部室']);
 assert.equal(archiveYear(rows[2].created_at),'2026');
 assert.equal(archiveYear(null),'日期待核');
 assert.deepEqual(groupArchiveYears(archiveFilterEntries(rows,parseArchiveFilters(''))).map(g=>[g.year,g.entries.length]),[['2026',3],['2025',1]]);
 assert.deepEqual(archiveFilterEntries(rows,parseArchiveFilters('?year=2026&q=%E9%80%9A%E4%BF%A1')).map(r=>r.slug),['memo']);
});
test('archive remains statically readable and adds online public posts on demand',()=>{
 const page=read('src/pages/archive.astro'), panel=read('src/components/ArchivePanel.svelte');
 assert.match(page,/getSortedPostsList\(\)/); assert.match(page,/ArchivePanel \{staticPosts\} client:load/);
 assert.match(panel,/\/api\/articles/);assert.match(panel,/controller.abort\(\)/);assert.match(panel,/馆藏文章仍然可以浏览/);
 assert.match(panel,/\/articles\/\?slug=/);assert.match(panel,/parseArchiveFilters\(location.search\)/);
 assert.match(panel,/\/changelog\//);assert.match(panel,/\/works\//);
 assert.match(panel,/在线新文暂时无法读取/);
});
test('about preserves historical source record, credits and links; changelog is evidence-based',()=>{
 const about=read('src/content/spec/about.md'),page=read('src/pages/about.astro'), log=JSON.parse(read('src/data/site-changelog.json'));
 for(const fact of ['450 条','343 万字','134 条','19 条','嘘暖liu','伊緒直道','2026-09-22','不等同于已在正式服发布','版权'])assert.ok(about.includes(fact),fact);
 assert.match(page,/wallpaperCatalog.map/);assert.match(page,/\/changelog\//);assert.match(page,/\/gallery\//);assert.match(page,/\/archive\//);
 assert.ok(log.length>=5);
 for (const entry of log) { assert.match(entry.date,/^\d{4}-\d{2}-\d{2}$/); assert.match(entry.time,/^\d{2}:\d{2}$/); assert.ok(entry.commits.length>0);for(const sha of entry.commits)assert.match(sha,/^[a-f0-9]{40}$/); }
 assert.deepEqual(log.map(e=>e.date+'T'+e.time),log.map(e=>e.date+'T'+e.time).sort().reverse());
 assert.match(read('src/pages/changelog.astro'),/此页不是线上部署证明/);
});
test('about directory removes only generated hash labels and keeps chapter anchors with responsive navigation',()=>{
 const page=read('src/pages/about.astro');
 assert.match(page,/slug:h.slug,label:h.text.replace\(\/\\s\*#\\s\*\$\/,\s*""\)\.trim\(\)/);
 assert.match(page,/<details class="about-mobile-toc">/);
 assert.match(page,/href=\{"#"\+section.slug\}/);
 assert.match(page,/slug:"wallpaper-credits"/);
 assert.match(page,/id="wallpaper-credits"/);
 assert.match(page,/about-toc\{position:sticky/);
 assert.match(page,/#main-grid > main:has\(\.about-museum\).*overflow:clip/);
 assert.match(page,/about-overview\{display:grid/);
 assert.match(page,/about-toc\{display:none\}/);
 assert.match(page,/about-mobile-toc\{display:block/);
 assert.match(page,/<Markdown class="about-markdown"><Content \/><\/Markdown>/);
});
