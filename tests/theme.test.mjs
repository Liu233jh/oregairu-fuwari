import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const css = readFileSync('src/styles/custom.css','utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const shell = readFileSync('src/pages/qa/mobile/[size].astro','utf8');
function hexLuminance(hex){
 const rgb=hex.replace('#','').match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
function ratio(a,b){const x=hexLuminance(a),y=hexLuminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const value=(block,token)=>block.match(new RegExp(token+':\\s*(#[a-fA-F0-9]{3,6})'))?.[1].replace(/^#([a-fA-F0-9])([a-fA-F0-9])([a-fA-F0-9])$/, '#$1$1$2$2$3$3');
const light=css.match(/:root\s*\{\s*--base-text:[^}]*\}/)[0], dark=css.match(/:root\.dark\s*\{[^}]*\}/)[0];
test('primary actions retain AA text contrast in both site modes',()=>{
 for(const block of [light,dark]) assert.ok(ratio(value(block,'--action-bg'),value(block,'--action-fg'))>=4.5);
});
test('theme accent and secondary ink contrast on canonical light/dark card surfaces',()=>{
 for(const [block,bg] of [[light,'#ffffff'],[dark,'#1b2229']]){
  for(const token of ['--accent-ink','--text-75','--positive-ink']) assert.ok(ratio(value(block,token),bg)>=4.5,token);
 }
});
test('mobile QA style is inline, fully scoped and not a shareable body selector',()=>{
 assert.match(shell,/<style is:inline>/);
 assert.match(shell,/<main class="mobile-qa-shell">/);
 const rules=shell.match(/<style is:inline>([\s\S]*?)<\/style>/)[1];
 for(const selector of rules.matchAll(/(?:^|})\s*([^{}]+)\{/g)) assert.ok(selector[1].trim().startsWith('.mobile-qa-shell'),selector[1]);
});
