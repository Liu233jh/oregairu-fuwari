import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const root='dist/client';
const read=p=>readFileSync(join(root,p),'utf8');
const required=['index.html','2/index.html','archive/index.html','works/index.html','club/index.html','quotes/index.html','character/index.html','yui/index.html','iroha/index.html','about/index.html','gallery/index.html','changelog/index.html','articles/index.html','privacy/index.html','rules/index.html','me/index.html','me/security/index.html','me/progress/index.html','admin/index.html','admin/panel/index.html','guestbook/index.html','commissions/index.html','admin/commissions/index.html','quotes-data.json','pagefind/pagefind.js','sitemap-index.xml','robots.txt','rss.xml'];
for(const path of required)assert.ok(existsSync(join(root,path)),path+' missing');
const sourcePosts=readdirSync('src/content/posts').filter(p=>p.endsWith('.md'));
for(const p of sourcePosts)assert.ok(existsSync(join(root,'posts',p.slice(0,-3),'index.html')),p+' missing');
const quotes=JSON.parse(read('quotes-data.json'));
assert.equal(quotes.items.length,quotes.total);
assert.ok(quotes.items.length>0);
const audit=JSON.parse(readFileSync('src/data/quote-provenance.json','utf8'));
const curation=JSON.parse(readFileSync('src/data/quote-curation.json','utf8'));
assert.equal(quotes.version,curation.version,"Quote data cache version must match compiled archive");
assert.deepEqual(quotes.items.map(q=>q.id).sort(),curation.active.slice().sort(),'Built quote IDs must match curated exhibition');
assert.equal(quotes.retiredCount,Object.keys(curation.retired).length);
const rank={verified:0,edition:1,pending:2};
assert.ok(quotes.items.every((q,i)=>!i||rank[quotes.items[i-1].provenance.status]<=rank[q.provenance.status]),'Quote exhibition must sort evidence tiers first');
assert.ok(quotes.items.every(q=>!['duplicate','paraphrase'].includes(q.provenance.status)),'Archive exposes duplicates or unreliable text');
const provenanceCount={verified:0,edition:0,pending:0,paraphrase:0,duplicate:0};
for(const q of quotes.items){
 assert.deepEqual(q.provenance,audit[q.id],q.id+' provenance not joined');
 provenanceCount[q.provenance.status]++;
}
assert.deepEqual(quotes.provenanceCount,provenanceCount);
for(const role of ['character','yui','iroha'])for(const m of read(role+'/index.html').matchAll(/href="\/quotes\/\?quote=([^"]+)"/g)) assert.ok(curation.active.includes(decodeURIComponent(m[1])),role+' invalid quote link');
const home=read('index.html');
const homeCritical=home.match(/<style[^>]*id="home-first-paint"[^>]*>([\s\S]*?)<\/style>/)?.[1]||'';
assert.ok(homeCritical && home.indexOf(homeCritical)<home.indexOf('</head>'),'Home full-bleed geometry must be inline before first paint');
assert.match(homeCritical,/#page-width-shell:has\(> #main-grid > main\[data-home="true"\]\)\s*\{[^}]*max-width:none/);
assert.match(homeCritical,/\.hero-full\s*\{[^}]*width:100%; margin-inline:0/);
assert.match(homeCritical,/\.hero-full-img\s*\{[^}]*object-fit:cover/);
assert.match(home,/<div id="page-width-shell"(?:\s|>)/);
assert.doesNotMatch(home,/<div id="content-wrapper"[^>]+onload-animation/,'Hero ancestor may not fade transparent on cold entry');

// The main route marker must exist before the legacy sidebar is parsed.
// This is a first-paint invariant, independent of client JS.
for(const path of ['index.html','works/index.html','club/index.html','articles/index.html','quotes/index.html','archive/index.html','about/index.html','gallery/index.html','changelog/index.html','me/index.html','me/security/index.html','me/progress/index.html','admin/index.html','admin/panel/index.html','admin/commissions/index.html','character/index.html','yui/index.html','iroha/index.html','posts/core-concepts/index.html']){
 const html=read(path);
 const start=html.match(/<main\b[^>]*id="swup-container"[^>]*>/)?.[0];
 assert.ok(start,path+' missing Swup main');
 const exhibit=['index.html','works/index.html','club/index.html','articles/index.html','quotes/index.html','archive/index.html','about/index.html','gallery/index.html','changelog/index.html','me/index.html','me/security/index.html','me/progress/index.html','admin/index.html','admin/panel/index.html','admin/commissions/index.html','character/index.html','yui/index.html','iroha/index.html'].includes(path);
 assert.ok(start.includes('data-exhibit="'+String(exhibit)+'"'),path+' incorrect SSR exhibition marker');
 assert.ok(start.includes('data-home="'+String(path==='index.html')+'"'),path+' incorrect SSR full-bleed marker');
 assert.ok(html.indexOf(start)<html.indexOf('id="sidebar"'),path+' sidebar is parsed before the route marker');
 const guard=html.indexOf('#swup-container[data-exhibit="true"] ~ #sidebar');
 assert.ok(guard>=0&&guard<html.indexOf('</head>'),path+' critical no-flash CSS must be in head');
}
// Performance invariants: exhibits omit the hidden historical profile entirely,
 // and a visitor who is only browsing does not eagerly import Pagefind.
for(const path of ['index.html','works/index.html','club/index.html','articles/index.html','quotes/index.html','archive/index.html','about/index.html','gallery/index.html','changelog/index.html','me/index.html','me/security/index.html','me/progress/index.html','admin/index.html','admin/panel/index.html','admin/commissions/index.html','character/index.html','yui/index.html','iroha/index.html']){
 const html=read(path);
 assert.doesNotMatch(html,/Profile Image of the Author|id="club-guide-heading"/,'Hidden sidebar transferred on '+path);
 assert.doesNotMatch(html,/DOMContentLoaded[^<]{0,30}loadPagefind|const pagefind = await import\(scriptUrl\)/,'Eager pagefind init on '+path);
 assert.match(html,/<div id="sidebar" hidden[^>]*>/,'Swup sidebar placeholder missing '+path);
}
assert.match(read('posts/core-concepts/index.html'),/id="club-guide-heading"[^>]*>奉仕部导览/,'Article contextual guide must remain');
assert.match(read('posts/core-concepts/index.html'),/name="author" content="Abyss探险者"/,'Fictional guide must not be the site author');
assert.match(read('quotes/index.html'),/id="char-filter"/,'Role-led quote browser missing');
assert.doesNotMatch(read('quotes/index.html'),/class="q-evidence"/,'Audit tiers must not dominate reader view');
const worksHead=read('works/index.html').split('</head>')[0];
assert.doesNotMatch(worksHead,/(?:covers\.openlibrary\.org|archive\.org)/,'Bookshelf makes an unnecessary external connection');
const covers=JSON.parse(readFileSync('src/data/novel-covers.json','utf8'));
for(const {cover} of Object.values(covers)) {
 const bytes=readFileSync(join(root,cover.slice(1)));
 assert.equal(bytes.toString('ascii',8,12),'WEBP','Cover not bundled: '+cover);
}
// Verify actual linked styles rather than all files in the build directory:
 // a global stylesheet accidentally omitted by route splitting can expose
 // normally closed navigation panels and remove the shared card/theme rules.
for(const path of [...required.filter(p=>p.endsWith('.html')),...sourcePosts.map(p=>'posts/'+p.slice(0,-3)+'/index.html')]){
 const html=read(path);
 const css=[...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(m=>read(m[1].replace(/^\//,''))).join('\n')+html;
 for(const selector of ['.float-panel-closed','.card-base','--card-bg:','--page-bg:','.custom-md']){
  assert.ok(css.includes(selector),path+' missing shared CSS '+selector);
 }
}
// Conditional child islands may not render at build time. Verify that their
// actual route head links include the styles before any member API resolves.
const conditionalRouteCss={
 'me/index.html':['.profile-editor .avatar-grid','.profile-editor .file-field','.account-privacy .deletion-panel'],
 'articles/index.html':['.article-actions .action','.article-comments .field','.online-markdown p'],
 'admin/index.html':['.online-markdown p'],
 'posts/core-concepts/index.html':['.article-actions .action','.article-comments .field'],
};
for(const [path,selectors] of Object.entries(conditionalRouteCss)){
 const html=read(path);
 const linked=[...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(m=>read(m[1].replace(/^\//,''))).join('\n')+html;
 for(const selector of [...selectors,'.member-avatar','.turnstile-challenge'])assert.ok(linked.includes(selector),path+' lost conditional selector '+selector);
}
const cssAssets=readdirSync(join(root,'_astro')).filter(p=>p.endsWith('.css')).map(p=>read('_astro/'+p)).join('\n');
assert.match(cssAssets,/\.cover-frame[^{}]*img[^{}]*\.cover-ready[^{}]*\{[^}]*opacity:1/,'Svelte image reveal style missing from compiled CSS');
assert.match(cssAssets,/\.cover-frame[^{}]*img[^{}]*\.cover-unavailable[^{}]*\{[^}]*display:none/,'Svelte fallback class missing from compiled CSS');



// The mobile harness must never inject its own palette, layout or font into site pages.
// Check every rendered public/admin route, not merely the homepage.
for(const path of [...required.filter(p=>p.endsWith('.html')),...sourcePosts.map(p=>'posts/'+p.slice(0,-3)+'/index.html')]){
 const html=read(path);
 assert.doesNotMatch(html,/#e4ebf3|#243752|mobile-qa-shell\{margin:0/,'QA harness styles leaked into '+path);
 assert.match(html,/<script[^>]*>[\s\S]*?classList\.add\(['"]dark['"]\)/,'Theme bootstrap missing on '+path);
}
assert.doesNotMatch(cssAssets,/#e4ebf3|#243752|mobile-qa-shell\{margin:0/,'QA harness styles leaked into shared bundled CSS');
for(const token of ['--text-90','--text-75','--action-bg','--action-fg','--accent-ink','--positive-ink'])
 assert.ok(cssAssets.includes(token+':'),token+' missing in production stylesheet');
assert.match(cssAssets,/:root\.dark\s*\{[^}]*color-scheme:dark/,'Dark native controls scheme is missing');
assert.match(cssAssets+read('quotes/index.html'),/\.archive-quotes\s+\.q-source\s*\{/,'Dynamic quote disclosure style not compiled');

const previewBuild=process.env.CF_PAGES==='1'&&!!process.env.CF_PAGES_BRANCH&&process.env.CF_PAGES_BRANCH!=='main';
if(previewBuild){
 assert.match(home,/<meta name="robots" content="noindex, nofollow"/,'Preview must discourage indexing');
 assert.ok(home.includes('aria-label="先行体验服"'),'Preview must identify its environment');
 assert.ok(existsSync(join(root,'qa/live2d/controls/index.html')),'Missing Live2D layout QA');
 assert.match(read('qa/live2d/controls/index.html'),/data-layout-preview="true"/);
 for(const size of ['desktop','360','390','430']){const path='qa/first-paint/'+size+'/index.html';assert.ok(existsSync(join(root,path)),'Missing script-disabled first paint QA '+size);assert.match(read(path),/sandbox="allow-same-origin"/);}
 assert.doesNotMatch(read('club/index.html'),/data-layout-preview="true"/);
 for(const w of [360,390,430]){const path='qa/mobile/'+w+'/index.html';assert.ok(existsSync(join(root,path)),'Missing preview mobile QA viewport '+w);assert.match(read(path),/<main class="mobile-qa-shell"/);assert.match(read(path),/\.mobile-qa-shell\{margin:0;background:#e4ebf3/);}
}else{
 assert.doesNotMatch(home,/<meta name="robots" content="noindex, nofollow"/,'Production public homepage must remain indexable');
 assert.ok(!home.includes('aria-label="先行体验服"'),'Production must not show preview badge');
 assert.ok(!existsSync(join(root,'qa/mobile/390/index.html')),'Mobile QA must not publish to production');
 assert.ok(!existsSync(join(root,'qa/first-paint/390/index.html')),'First-paint QA must not publish to production');
 assert.ok(!existsSync(join(root,'qa/live2d/controls/index.html')),'Live2D fixture must not publish to production');
}
assert.ok(existsSync(join(root,'_astro/404.html')),'Missing assets must return 404, not the homepage');
assert.match(read('_headers'),/https:\/\/preview\.oregairu\.top\/_astro\/\*\s+! Cache-Control\s+Cache-Control: public, max-age=0, must-revalidate/,'Preview assets must revalidate');
assert.match(read('_headers'),/https:\/\/preview\.oregairu\.top\/\*\s+X-Robots-Tag: noindex, nofollow/,'Preview custom domain header missing');
const next=home.indexOf('id="home-next"');
const welcome=home.indexOf('class="foyer-welcome"');
const gallery=home.indexOf('aria-label="展馆导览"');
assert.ok(next>=0 && next<welcome && welcome<gallery,'Home chapter order regressed');
assert.ok(home.includes('aria-controls="home-next"'),'Hero scroll target missing');
assert.equal((home.match(/id="home-next"/g)||[]).length,1,'Duplicate arrival targets');
assert.match(home,/rel="canonical" href="https:\/\/oregairu\.top\//);
for(const path of ['/works/','/quotes/','/club/','/articles/']) assert.ok(home.includes('href="'+path+'"'),path+' missing home navigation');
for(const name of ['雪之下雪乃','由比滨结衣','一色彩羽']){assert.ok(home.includes(name+'角色档案'),name+' homepage guide missing');assert.ok(read('club/index.html').includes(name+'角色档案'),name+' club guide missing');}
assert.ok(home.includes('cast-grid') && home.includes('foyer-icon'), 'Homepage cast and matching icons missing');
for(const name of ['portrait-yukino','portrait-yui','portrait-iroha','works','quotes','club-restored','journal'])assert.ok(home.includes(name+'.'),name+' generated asset missing');
for(const label of ['作品档案','语录档案','奉仕部','春学专栏']) assert.ok(home.includes(label),label+' missing home label');
for(const name of ['season-1','season-2','season-3']) assert.ok(read('works/index.html').includes('/posts/'+name+'/'));
const works=read('works/index.html');
assert.equal(works.match(/<h1 id="timeline-title"[^>]*>(.*?)<\/h1>/s)?.[1]?.replace(/<[^>]*>/g,''),'从初见，直到真物。','Timeline primary heading missing');
for(const label of ['动画编年','原著书架','我的追番进度','第一季 OVA','第二季 OVA','第三季 OVA'])assert.ok(works.includes(label),label+' missing timeline');
for(const track of ['three-together','yui-decision','yukitoki','harumodoki'])assert.ok(existsSync(join(root,'music',track+'.mp3')),track+' missing approved playback asset');
assert.ok(home.includes('MusicPlayer'),'global player not mounted');

const club=read('club/index.html');
for(const path of ['/guestbook/','/commissions/'])assert.ok(club.includes('href="'+path+'"'),path+' missing correspondence entry');
assert.ok(club.includes('部室通信') && club.includes('仅你与站长'));
assert.match(read('robots.txt'),/Disallow: \/commissions\//);
for(const path of ['/character/','/yui/','/iroha/','/quotes/?char=yukino','/quotes/?char=yui','/quotes/?char=iroha','/posts/character-guide/','#club-cast']) assert.ok(club.includes('href="'+path+'"'),path+' missing club navigation');
for(const label of ['今天想见谁？','部室互动指南','从部室走进故事','2 套服装','14 个表情','27 项动作']) assert.ok(club.includes(label),label+' missing club content');
assert.equal((club.match(/id="l2d-canvas"/g)||[]).length,1,'Unified club must mount exactly one Live2D canvas');
assert.ok(club.includes('data-selectable="true"') && club.includes('舞台接近视口时自动加载'),'Club must auto-load near the viewport');
assert.match(club,/<button[^>]+id="l2d-activate"[^>]*hidden[^>]*>重试互动<\/button>/,'Retry must be hidden until a load failure');
assert.match(club,/<div[^>]+id="l2d-loading"[^>]*hidden/,'Fast entry must not show a loading card');
assert.doesNotMatch(club,/<link[^>]+rel="preload"[^>]+href="[^"]*live2d\//,'Club must not preload any Live2D resources before activation');
for(const character of ['yukino','yui','iroha']) assert.ok(club.includes('data-character="'+character+'"'),'Club stage missing '+character+' selector');
assert.doesNotMatch(home,/href="\/oregairu-fuwari\//);
for(const p of ['admin/index.html','admin/panel/index.html','me/index.html','me/security/index.html','me/progress/index.html','commissions/index.html','admin/commissions/index.html']){
 assert.match(read(p),/name="robots" content="noindex, nofollow"/);
}
for(const p of ['robots.txt','sitemap-index.xml','rss.xml'])assert.ok(read(p).includes('https://oregairu.top/'),p+' wrong origin');
for(const z of readdirSync(root).filter(p=>/^sitemap-\d+\.xml$/.test(p))){
 const text=read(z);
 assert.doesNotMatch(text,/<loc>https:\/\/oregairu\.top\/qa\//);
 assert.doesNotMatch(text,/<loc>https:\/\/oregairu\.top\/(?:admin(?:\/(?:panel|commissions))?|me(?:\/[^/]+)*|commissions)\/?<\/loc>/);
}
for(const [path,color] of [['character','#62b6ff'],['yui','#f77fa8'],['iroha','#f0c04a']]){
 const markup=read(path+'/index.html');
 assert.ok(markup.includes('id="l2d-canvas"'),path+' model canvas missing');
 assert.ok(markup.includes('--c-char:'+color),path+' accent mismatch');
 assert.doesNotMatch(markup,/class="l2d-(?:skeleton|atmosphere|ring|dots)/);
}
assert.ok(!read('robots.txt').includes('Disallow: /_astro/'));
assert.match(read('robots.txt'),/Disallow: \/qa\//);
if(previewBuild)assert.match(home,/dataset\.perfLab/);else assert.doesNotMatch(home,/dataset\.perfLab/);
console.log('Production build verified:',sourcePosts.length,'posts,',quotes.items.length,'quotes, canonical URLs, private pages and search assets.');

// All passive HTML assets on generated routes must be same-origin.
// Explicit source links are not asset loads; CAPTCHA script is loaded only on registration.
for(const path of [...required.filter(p=>p.endsWith('.html')),...sourcePosts.map(p=>'posts/'+p.slice(0,-3)+'/index.html')]){
 const html=read(path);
 assert.doesNotMatch(html,/<(?:img|source|script|audio|video|iframe)\b[^>]*\b(?:src|poster)\s*=\s*["'](?:https?:)?\/\//i,'Remote page asset: '+path);
 assert.doesNotMatch(html,/<link\b[^>]*\brel=["'](?:stylesheet|preload|preconnect|dns-prefetch|modulepreload)["'][^>]*\bhref=["'](?:https?:)?\/\//i,'Remote resource hint: '+path);
}

for(const key of ['club','yukino','yui','iroha','hachiman','komachi','hiratsuka','haruno-v3','hayama','totsuka','miura','ebina','kawasaki']){
 const path='avatars/'+key+'.webp';const image=readFileSync(join(root,path));
 assert.equal(image.toString('ascii',8,12),'WEBP',path+' must use local WebP');
 assert.ok(image.length<65_536,path+' default avatar too large');
}
const mathCss=read('vendor/katex/0.16.27/katex.min.css');
assert.ok(existsSync(join(root,'vendor/katex/0.16.27/LICENSE')));
for(const [,font] of mathCss.matchAll(/url\((fonts\/[^)]+)\)/g))
 assert.ok(existsSync(join(root,'vendor/katex/0.16.27',font)),'Missing local math font '+font);
assert.doesNotMatch(read('index.html'),/<link[^>]+href="[^"]*katex[^"]*"/i,'Eager KaTeX style on homepage');
