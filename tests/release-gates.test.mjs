import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, readdirSync, existsSync, statSync} from 'node:fs';
import {join, dirname, relative} from 'node:path';

const migrations = readdirSync('migrations').filter(s=>s.endsWith('.sql')).sort();
const sql = name=>readFileSync(join('migrations', name),'utf8');
const apply = (db, files=migrations)=>files.forEach(f=>db.exec(sql(f)));
const columns = (db, table)=>db.prepare('PRAGMA table_info('+table+')').all().map(row=>row.name);
function requireSchema(db){
  const required={
    users:['id','email','password_hash','name','role','email_verified','created_at'],
    sessions:['id','user_id','expires_at','created_at'],
    login_codes:['email','code_hash','attempts','last_sent','expires_at','created_at'],
    auth_rate_limits:['key','window_start','hits','expires_at'],
    comments:['id','user_id','target_type','target_id','body','status','created_at'],
    favorites:['user_id','target_type','target_id','created_at'],
    articles:['id','slug','title','description','content','tags','status','created_at'],
    likes:['user_id','post_slug'],
    guestbook_entries:['id','user_id','parent_id','body','status','created_at'],
    guestbook_likes:['entry_id','user_id'],
    guestbook_reports:['entry_id','user_id','reason','status'],
    commissions:['id','user_id','status','owner_read_through','admin_read_through'],
    commission_messages:['id','commission_id','sender_role','body'],
    member_profiles:['user_id','avatar_key','avatar_version','avatar_blob'],
    account_deletion_codes:['user_id','session_hash','code_hash','expires_at','last_sent','attempts','claim_token'],
    auth_session_devices:['session_id','method','label','authenticated_at','mfa_version','mfa_until'],
    admin_mfa:['user_id','version','encrypted_secret','recovery_hashes','last_totp_step','enrolled_at'],
    admin_mfa_pending:['user_id','session_id','version','base_version','encrypted_secret','recovery_hashes','expires_at'],
    admin_security_audit:['id','actor_user_id','event','target','created_at'],
    member_progress:['user_id','enabled','revision','checked','reading'],
    article_versions:['article_id','revision','title','description','content','tags','status','saved_at','source'],
    article_workspaces:['id','owner_id','revision','base_article_id','base_article_revision','base_slug','slug','title','description','tags','content','updated_at'],
  };
  for(const [table, keys] of Object.entries(required)){
    const actual=columns(db,table);
    for(const key of keys)assert.ok(actual.includes(key),table+'.'+key+' missing');
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
}
test('all SQL migrations fresh install, then reapply safely', t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  apply(db);requireSchema(db);
  apply(db);requireSchema(db);
});
test('upgrade old baseline with existing synthetic users, OTP, sessions, articles and favorites', t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  apply(db,[migrations[0]]);
  db.exec(`
    INSERT INTO users(id,email,password_hash,name,email_verified) VALUES(1,'fixture@example.invalid','fixture-hash','fixture',1);
    INSERT INTO login_codes(email,code_hash,expires_at,attempts,last_sent,created_at) VALUES('fixture@example.invalid','fixture-code',9999999999,3,10,10);
    INSERT INTO sessions(id,user_id,expires_at) VALUES('fixture-session',1,'2099-01-01');
    INSERT INTO articles(id,slug,title,content) VALUES(1,'fixture-post','fixture','fixture-content');
    INSERT INTO favorites(user_id,target_type,target_id) VALUES(1,'post','fixture-post');
    INSERT INTO comments(user_id,target_type,target_id,body) VALUES(1,'post','fixture-post','fixture-comment');
    INSERT INTO likes(post_slug,user_id) VALUES('fixture-post',1);
  `);
  const tables=['users','login_codes','sessions','articles','favorites','comments','likes'];
  const snapshot=()=>tables.map(x=>db.prepare('SELECT * FROM '+x).all());
  const previous=snapshot();
  apply(db,migrations.slice(1));
  requireSchema(db);
  assert.deepEqual(snapshot(),previous,'upgrade may not mutate prior records');
  apply(db);
  assert.deepEqual(snapshot(),previous,'idempotent migration retry may not mutate records');
});
test('known historical drift: CREATE IF NOT EXISTS does not repair a missing favorites timestamp', t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  // Mimic precisely the documented drift, not an asserted copy of real production.
  db.exec('CREATE TABLE favorites(user_id INTEGER NOT NULL,target_type TEXT NOT NULL,target_id TEXT NOT NULL,PRIMARY KEY(user_id,target_type,target_id))');
  apply(db);
  assert.throws(()=>requireSchema(db),/favorites.created_at missing/);
  // Documented empty preview table repair (do not execute on remote or populated DB).
  db.exec("ALTER TABLE favorites ADD COLUMN created_at TEXT NOT NULL DEFAULT (datetime('now'))");
  requireSchema(db);
  db.exec("INSERT INTO users(id,email,password_hash) VALUES(1,'fixture@example.invalid','fixture')");
  db.exec("INSERT INTO favorites(user_id,target_type,target_id) VALUES(1,'quote','fixture')");
  assert.match(db.prepare('SELECT created_at FROM favorites').get().created_at,/^\d{4}-\d{2}-\d{2}/);
});
function assertFile(path, source){
  assert.ok(existsSync(path),source+': missing '+path);
  assert.ok(statSync(path).isFile()&&statSync(path).size>0,source+': empty/non-file '+path);
}
function files(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?files(join(dir,d.name)):[join(dir,d.name)]);
}
test('wallpaper, novel cover and music manifest paths exist in assembled public assets',()=>{
  const wall=JSON.parse(readFileSync('src/data/hero-wallpapers.json','utf8'));
  for(const w of wall)for(const [key,value] of Object.entries(w))if(typeof value==='string'&&value.startsWith('/'))assertFile(join('public',value),w.id+':'+key);
  const covers=JSON.parse(readFileSync('src/data/novel-covers.json','utf8'));
  for(const [id,w] of Object.entries(covers))assertFile(join('public',w.cover),'cover '+id);
  const music=readFileSync('src/data/music-tracks.ts','utf8');
  const sources=[...music.matchAll(/src:\s*"([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(sources).size,sources.length);
  for(const src of sources)assertFile(join('public',src),'music manifest');
});
test('Live2D manifests point to bundled local model, textures, poses, expressions and motions',()=>{
  const models=files('public/live2d/models').filter(x=>x.endsWith('.model3.json'));
  assert.ok(models.length>0);
  for(const model of models){
    const refs=JSON.parse(readFileSync(model,'utf8')).FileReferences;
    // FileReferences contains filenames plus display names; only check actual path fields.
    const paths=[refs.Moc,refs.Physics,refs.Pose,refs.DisplayInfo,refs.UserData,...(refs.Textures||[]),
      ...(refs.Expressions||[]).map(x=>x.File),
      ...Object.values(refs.Motions||{}).flatMap(list=>list.flatMap(x=>[x.File,x.Sound]))].filter(Boolean);
    for(const p of paths){
      const file=join(dirname(model),p);
      assert.ok(!relative('public/live2d',file).startsWith('..'),'model path escapes public/live2d '+model);
      assertFile(file,model);
    }
  }
});

test('weak network: failed shared read retries instead of caching rejection',async t=>{
  const {sharedRead}=await import('../src/scripts/shared-read.ts');
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  let calls=0;
  globalThis.fetch=async()=>{
    if(++calls===1)throw new TypeError('simulated network interruption');
    return {json:async()=>({ok:true})};
  };
  await assert.rejects(sharedRead('/api/release-offline-fixture'),/network interruption/);
  assert.deepEqual(await sharedRead('/api/release-offline-fixture'),{ok:true});
  assert.equal(calls,2);
});
