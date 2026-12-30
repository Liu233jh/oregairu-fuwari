import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../src/components/CommissionBox.svelte',import.meta.url),'utf8');
test('only an empty idle inbox has compact reading space; composer, selected letters and loading retain their layout',()=>{
 assert.match(source,/class:compact-inbox=\{!composing&&!selected&&!detailLoading&&!detailError&&!tickets\.length&&!listLoading&&!listError\}/);
 assert.match(source,/\.compact-inbox \.mail-desk\{min-height:0\}/);
 assert.match(source,/\.compact-inbox \.desk-empty\{min-height:0/);
});
