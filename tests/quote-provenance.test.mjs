import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
const dir = new URL("../src/content/quotes/", import.meta.url);
const records = JSON.parse(readFileSync(new URL("../src/data/quote-provenance.json", import.meta.url), "utf8"));
const files = readdirSync(dir).filter(x=>x.endsWith(".md"));
const ids = files.map(x=>x.slice(0,-3));
const validStatuses = new Set(["verified","edition","pending","paraphrase","duplicate"]);
const entries = Object.entries(records);
test("all current quote collection IDs have one explicit audit record",()=>{
  assert.deepEqual(Object.keys(records).sort(),ids.sort());
  for(const [id,p] of entries) {
    assert(validStatuses.has(p.status),id);
    assert.equal(typeof p.reason,"string",id);
    assert(p.reason.trim().length>=5,id);
  }
});
test("verified records require direct evidence, clear location and HTTPS citation",()=>{
  for (const [id,p] of entries) {
    if (p.status==="verified") {
      assert(p.location && p.sourceLabel && p.sourceUrl,id);
      assert.equal(new URL(p.sourceUrl).protocol,"https:",id);
    }
    if(p.sourceUrl) assert.equal(new URL(p.sourceUrl).protocol,"https:",id);
  }
  assert.equal(records.f0000.status,"verified");
  for (const id of ["f0001","f0002","f0003"]) {
    assert.equal(records[id].status,"verified",id);
    assert.match(records[id].sourceUrl,/^https:\/\/sc-portal\.tameshiyo\.me\/9784094512625/);
  }
  assert.equal(records.f0007.status,"edition");
  assert.match(records.f0007.location,/第1卷/);
  for (const [id,p] of entries) { if(p.status==="edition"){assert(p.location && p.sourceLabel && ["exact","variant"].includes(p.matchType),id); assert(!p.sourceUrl,id); }}
  assert.equal(records.q0418.status,"paraphrase");
  assert.equal(records.q0311.status,"edition");
  for (const [id,key] of Object.entries({q0311:"hachiman",q0427:"sagami",q0171:"yui",q0279:"meguri",q0341:"hachiman",q0419:"yukino",f0007:"hachiman",f0019:"hachiman",f0022:"hachiman",q0002:"hachiman",q0026:"hachiman",q0028:"hachiman",q0050:"komachi",q0054:"hachiman",q0115:"hachiman",q0138:"hiratsuka",q0236:"yukino-mother",q0262:"hiratsuka",q0267:"hachiman",q0268:"yukino-mother"})) assert.match(readFileSync(new URL(id+".md",dir),"utf8"),new RegExp("character: \""+key+"\""),id);
  assert.match(records.f0000.sourceUrl,/^https:\/\/www\.tbs\.co\.jp\//);
});
test("duplicates retain stable IDs and target an existing nonduplicate canonical entry",()=>{
  for(const [id,p] of entries) {
    if(p.status!=="duplicate") continue;
    assert(p.duplicateOf && p.duplicateOf!==id,id);
    assert(records[p.duplicateOf] && records[p.duplicateOf].status!=="duplicate",id);
  }
  assert.equal(records.q0018.duplicateOf,"f0011");
});
test("exact duplicate strings and external-work / commentary risks remain flagged",()=>{
  const seen=new Map();
  for(const id of ids) {
    const md=readFileSync(new URL(id+".md",dir),"utf8");
    const raw=md.match(/^text:\s*(.+)$/m)?.[1];
    assert(raw,id);
    if(seen.has(raw)) {
      const prev=seen.get(raw);
      assert([records[id].status,records[prev].status].includes("duplicate"),id+" / "+prev);
    } else seen.set(raw,id);
  }
  assert.equal(records.q0432.status,"paraphrase");
  assert.equal(records.q0416.status,"paraphrase");
  assert.equal(records.f0009.status,"paraphrase");
});

test("current audit distinguishes official from private translation and preserves all 450 historical IDs and seven rechecked excerpts",()=>{const counts={};for(const p of Object.values(records))counts[p.status]=(counts[p.status]||0)+1;assert.deepEqual(counts,{verified:4,pending:365,edition:64,paraphrase:12,duplicate:12});});
