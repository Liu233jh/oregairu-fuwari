import {readFileSync,existsSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
const root=resolve('dist/client');
const routes=['index.html','works/index.html','club/index.html','quotes/index.html','articles/index.html','posts/core-concepts/index.html'];
const bytes=files=>[...files].reduce((a,f)=>{const b=readFileSync(f);return {raw:a.raw+b.length,gzip:a.gzip+gzipSync(b).length}}, {raw:0,gzip:0});
function resolveAsset(src,from=root){if(!src||/^https?:/.test(src))return null;const f=src.startsWith('/')?join(root,src.slice(1)):resolve(from,src);return f.startsWith(root)&&existsSync(f)?f:null}
const metrics={};
for(const route of routes){
 const b=readFileSync(join(root,route));const html=b.toString(),js=new Set(),css=new Set();
 const addJS=(file)=>{if(!file||js.has(file)||!file.endsWith('.js'))return;js.add(file);const code=readFileSync(file,'utf8');
  // Follow static ES module dependencies, not imports triggered by later interaction.
  for(const m of code.matchAll(/(?:\b(?:import|export)\s*[^"'();]*?\bfrom\s*|\bimport\s*)["']([^"']+\.js)["']/g))addJS(resolveAsset(m[1],dirname(file)));
 };
 for(const m of html.matchAll(/<(?:script|astro-island)\b[^>]*>/g)){
  for(const a of m[0].matchAll(/(?:src|component-url|renderer-url)="([^"]+\.js)"/g))addJS(resolveAsset(a[1]));
 }
 for(const m of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)){const p=resolveAsset(m[1]);if(p)css.add(p)}
 metrics[route]={html_raw:b.length,html_gzip:gzipSync(b).length,css_count:css.size,css_raw:bytes(css).raw,css_gzip:bytes(css).gzip,js_static_count:js.size,js_static_raw:bytes(js).raw,js_static_gzip:bytes(js).gzip,sidebarImage:html.includes('Profile Image of the Author')};
}
console.log(JSON.stringify(metrics,null,2));
