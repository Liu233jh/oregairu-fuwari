import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeHue} from '../src/utils/theme-preferences.ts';
test('corrupt or unavailable saved hue resolves to a safe valid angle',()=>{
 for(const bad of [undefined,null,'','   ','NaN','Infinity','245x','abc',-5,999,Infinity,{},true])assert.equal(normalizeHue(bad),247);
 assert.equal(normalizeHue('0'),0);assert.equal(normalizeHue('360'),360);assert.equal(normalizeHue('246.7'),247);assert.equal(normalizeHue(null,199),199);
});
test('first paint has a CSS-only palette fallback and the runtime has one theme owner',()=>{
 const layout=readFileSync('src/layouts/Layout.astro','utf8');const navbar=readFileSync('src/components/Navbar.astro','utf8');
 assert.match(layout,/--hue:var\(--configHue,247\)/);assert.match(layout,/Number\.isFinite\(parsedHue\)/);assert.match(layout,/style\.colorScheme/);
 assert.doesNotMatch(navbar,/localStorage\.theme|switchBtn\.onclick/);
});
