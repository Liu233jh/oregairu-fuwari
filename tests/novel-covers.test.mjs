import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const timeline=readFileSync('src/data/works-timeline.ts','utf8');
const covers=JSON.parse(readFileSync('src/data/novel-covers.json','utf8'));
const volumes=JSON.parse(timeline.match(/export const volumes=(\[.*?\]) as const/)[1]);
test('original Japanese cover metadata covers all 18 independently tracked volumes',()=>{
 assert.equal(volumes.length,18);
 assert.deepEqual(Object.keys(covers).sort(),[...volumes].sort());
 const isbn=new Set(),image=new Set();
 for(const v of volumes){
  const x=covers[v];
  assert.match(x.isbn,/^978409\d{7}$/);
  const digits=x.isbn.split('').map(Number);
  assert.equal(digits.reduce((a,d,i)=>a+d*(i%2?3:1),0)%10,0);
  assert.equal(x.publisher,'https://www.shogakukan.co.jp/books/'+x.isbn.slice(4,12));
  assert.equal(x.source,'https://openlibrary.org/isbn/'+x.isbn);
  assert.match(x.cover,/^https:\/\/covers\.openlibrary\.org\/b\/id\/\d+-M\.jpg\?default=false$/);
  isbn.add(x.isbn);image.add(x.cover);
 }
 assert.equal(isbn.size,18);assert.equal(image.size,18);
});
