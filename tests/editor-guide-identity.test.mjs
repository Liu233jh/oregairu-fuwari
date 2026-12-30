import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('fictional exhibit guide is distinct from the site editor and article metadata',()=>{
 const config=read('src/config.ts'),layout=read('src/layouts/Layout.astro'),post=read('src/pages/posts/[...slug].astro');
 assert.match(config,/siteEditorConfig\s*=\s*\{ name: "Abyss探险者"/);
 assert.match(config,/profileConfig:[\s\S]*?name: "雪之下雪乃"/);
 assert.match(layout,/<meta name="author" content=\{siteEditorConfig.name\}>/);
 assert.match(layout,/title=\{siteConfig.title\} href=\{`\$\{Astro.site\}rss.xml`\}/);
 assert.match(post,/name: siteEditorConfig.name/);
 assert.doesNotMatch(layout,/profileConfig\.name/);
 assert.doesNotMatch(post,/profileConfig\.name/);
 assert.match(read('src/content/spec/about.md'),/Abyss探险者/);
 assert.match(read('src/components/Footer.astro'),/siteEditorConfig\.name/);
 assert.match(read('src/components/Footer.astro'),/siteEditorConfig\.bilibili/);
});
