import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {sha256} from '../functions/api/_lib.js';
import {hashPassword} from '../functions/api/auth/_password.js';
import {onRequestPost as passwordLogin} from '../functions/api/auth/password.js';
import {onRequestPost as verifyEmail} from '../functions/api/auth/verify.js';
import {onRequestGet as securityGet,onRequestPost as securityPost} from '../functions/api/auth/security.js';
const source=name=>readFileSync(new URL('../src/components/'+name+'.svelte',import.meta.url),'utf8');
const auth=source('AuthButton'),security=source('AccountSecurity');
test('security page has explicit setup action, transition steps, and expired-email recovery',()=>{
 assert.match(security,/<button type="button" class="primary" disabled=\{busy\} on:click=\{reauthenticate\}>\{data.enrolled\?'更新验证器 · 先验证邮箱':'开启二次验证'\}/);
 assert.match(security,/aria-label="二次验证开启流程"/);
 assert.match(security,/payload.action==='begin-enroll'&&d.reason==='fresh_email_required'/);
 assert.match(security,/data=\{\.\.\.data,emailReauth:false\}/);
 assert.match(security,/验证成功将建立新的登录会话/);
 const click=security.slice(security.indexOf(' function reauthenticate'),security.indexOf(' const clearEnrollment'));
 assert.doesNotMatch(click,/fetch\(|sendCode\(|logout\(/);
});
test('reauth uses trusted current identity, not event email; aborts if account changes',async()=>{
 const calls=[],errors=[],server={id:3,email:' OWNER@EXAMPLE.INVALID ',role:'admin'};
 const sandbox={busy:false,modalOpen:false,user:null,reauthFor:null,msg:'',load:async fresh=>{calls.push(['load',fresh]);sandbox.user=server;return true;},reauthError:message=>errors.push(message),openAuth:async (...args)=>calls.push(['open',...args])};
 vm.createContext(sandbox);
 const fns=auth.slice(auth.indexOf(' async function openSecurityReauth'),auth.indexOf(' function cancelDialog'));
 vm.runInContext(fns,sandbox);
 let prevented=false;
 await sandbox.openSecurityReauth({preventDefault(){prevented=true;},detail:{userId:3,email:'attacker@example.invalid'}});
 assert.equal(prevented,true);
 assert.equal(calls.at(-1)[0],'open');assert.equal(calls.at(-1)[1],'login');
 assert.equal(calls.at(-1)[2].id,3);assert.equal(calls.at(-1)[2].email,'owner@example.invalid');
 sandbox.reauthFor=calls.at(-1)[2];
 assert.equal(await sandbox.ensureReauthIdentity(),true);
 server.id=4;
 assert.equal(await sandbox.ensureReauthIdentity(),false);
 assert.match(sandbox.msg,/登录状态已变化/);
 const before=calls.filter(c=>c[0]==='open').length;
 await sandbox.openSecurityReauth({preventDefault(){},detail:{userId:3}});
 assert.equal(calls.filter(c=>c[0]==='open').length,before);assert.equal(errors.length,1);
});
test('locked reauth cannot switch, register, reset, change email or auto-logout on cancel',()=>{
 assert.match(auth,/const cleanEmail=\(\)=>reauthFor\?reauthFor.email/);
 assert.match(auth,/async function switchMode\(value\)\{if\(busy\|\|reauthFor\)return/);
 assert.match(auth,/function backToEmail\(\)\{if\(busy\|\|reauthFor\)return/);
 assert.match(auth,/disabled=\{busy\|\|resetForUser\|\|!!reauthFor\}/);
 assert.match(auth,/\{#if !reauthFor&&!isRegistration&&!isReset&&!sent\}/);
 assert.match(auth,/\{#if reauthFor\}<button[^>]+on:click=\{closeAuth\}>取消验证，返回安全页/);
 const sendCode=auth.slice(auth.indexOf(' async function sendCode'),auth.indexOf(' async function finishAuth'));
 const guard=sendCode.indexOf('if(!await ensureReauthIdentity())return;');
 const fetchRequest=sendCode.indexOf("fetch('/api/auth/request-code'");
 assert.ok(guard>=0 && guard<fetchRequest,'trusted current account must be checked before requesting an OTP');
 assert.equal((sendCode.match(/fetch\(/g)||[]).length,1,'no second, automatic OTP fetch');
 assert.match(auth,/if\(!await ensureReauthIdentity\(\)\)return;\s*const r=await fetch\('\/api\/auth\/verify'/);
 assert.match(auth,/mode:reauthFor\?'login':mode,code,\.\.\.\(wantsPassword&&!reauthFor/);
 const close=auth.slice(auth.indexOf(' function closeAuth'),auth.indexOf(' const reauthError'));
 assert.doesNotMatch(close,/fetch\(|logout\(/);
});
test('actual auth APIs establish fresh-email session without revoking old session or skipping password gate',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');
 for(const f of readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 const DB={prepare(sql){let v=[];return{bind(...a){v=a;return this},async first(){return db.prepare(sql).get(...v)??null},async all(){return{results:db.prepare(sql).all(...v)}},execute(){if(/^\s*SELECT/i.test(sql))return{results:db.prepare(sql).all(...v),meta:{changes:0}};const r=db.prepare(sql).run(...v);return{meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}},async run(){return this.execute()}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const email='owner@example.invalid',password='synthetic-4321',base='https://preview.oregairu.top',env={DB,CODE_PEPPER:'synthetic-pepper',ADMIN_EMAIL:email,ADMIN_MFA_KEY:'1234567890abcdef'.repeat(4)};
 db.prepare('INSERT INTO users(email,password_hash,name,email_verified) VALUES(?,?,?,1)').run(email,await hashPassword(password,env.CODE_PEPPER),'站长');
 const request=(path,body,cookie)=>new Request(base+path,{method:body===undefined?'GET':'POST',headers:{origin:base,'content-type':'application/json',...(cookie?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const call=(h,path,body,cookie)=>h({env,request:request(path,body,cookie)});
 const cookie=r=>r.headers.get('set-cookie').split(';')[0];
 const old=await call(passwordLogin,'/api/auth/password',{email,password});
 assert.equal(old.status,200);const oldCookie=cookie(old);
 assert.equal((await (await call(securityGet,'/api/auth/security',undefined,oldCookie)).json()).emailReauth,false);
 const code='238914',now=Math.floor(Date.now()/1000);
 const otpHash=await sha256(JSON.stringify(['existing-login',email,code,env.CODE_PEPPER]));
 db.prepare('INSERT INTO login_codes(email,code_hash,expires_at,attempts,last_sent,created_at) VALUES(?,?,?,0,?,?)').run(email,otpHash,now+600,now,now);
 assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,1);
 const bad=await call(verifyEmail,'/api/auth/verify',{email,mode:'login',code:'000000'},oldCookie);
 assert.equal(bad.status,400);assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,1);
 const fresh=await call(verifyEmail,'/api/auth/verify',{email,mode:'login',code},oldCookie);
 assert.equal(fresh.status,200);const newCookie=cookie(fresh);assert.notEqual(newCookie,oldCookie);
 assert.equal((await (await call(securityGet,'/api/auth/security',undefined,newCookie)).json()).emailReauth,true);
 assert.equal((await (await call(securityGet,'/api/auth/security',undefined,oldCookie)).json()).emailReauth,false);
 assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,2);
 const invalid=await call(securityPost,'/api/auth/security',{action:'begin-enroll',password:'wrong'},newCookie);
 assert.equal(invalid.status,400);assert.equal(db.prepare('SELECT count(*) n FROM admin_mfa').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM admin_mfa_pending').get().n,0);
});

test('compiled MFA input patterns accept exactly six ASCII digits',async()=>{
 const {compile}=await import('svelte/compiler');
 const compiled=compile(security,{filename:'AccountSecurity.svelte',generate:'client'}).js.code;
 assert.equal([...compiled.matchAll(/'pattern', "\[0-9\]\{6\}"/g)].length,2);
 const pattern=/^[0-9]{6}$/;
 for(const value of ['012345','123456','999999'])assert.ok(pattern.test(value));
 for(const value of ['12345','1234567','12345a','123 45'])assert.ok(!pattern.test(value));
});

test('successful MFA binding refreshes authoritative status once and separately labels bound and device states',async()=>{
 const calls=[],listeners={},identity={id:7,role:'admin',adminMfaEnrolled:true};
 const sandbox={onMount:fn=>fn(),document:{addEventListener(){},removeEventListener(){},hidden:false},window:{addEventListener:(name,fn)=>listeners[name]=fn,removeEventListener(){},dispatchEvent(e){calls.push(['event',e.type]);listeners[e.type]?.(e);return true;}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},fetch:async(path,opts)=>{
  calls.push([path,opts?.method||'GET']);
  const d=opts?.method==='POST'?{ok:true,userId:7,enrolled:true,verified:true}:path==='/api/me'?{user:identity}:{userId:7,admin:true,enrolled:true,verified:true,enrollmentVersion:'binding',configured:true};
  return {ok:true,json:async()=>d};
 }};
 vm.createContext(sandbox);
 const script=security.match(/<script>([\s\S]*?)<\/script>/)[1].replace(" import {onMount} from 'svelte';",'');
 vm.runInContext(script,sandbox);
 // Wait for onMount reads, then simulate a previously displayed pending binding.
 await new Promise(r=>setImmediate(r));
 vm.runInContext("data={userId:7,admin:true,enrolled:false,verified:true};pending={enrollmentId:'binding'};saved=true;otp='012345';replacementRequested=true;",sandbox);
 calls.length=0;
 await sandbox.confirmBinding();
 assert.deepEqual(calls,[['/api/auth/security','POST'],['/api/me','GET'],['/api/auth/security','GET'],['event','oregairu:auth']]);
 assert.equal(vm.runInContext('data.enrolled&&data.verified&&!pending&&!replacementRequested&&!loading',sandbox),true);
 assert.match(vm.runInContext('message',sandbox),/已绑定/);
 assert.match(security,/已开启 · 已绑定/);assert.match(security,/本设备待验证/);assert.match(security,/data\.enrolled&&data\.verified&&!replacementRequested/);
});

test('uncertain response can reconcile committed binding without asking to bind again',async()=>{
 const sandbox={onMount:()=>{},window:{dispatchEvent(){}},fetch:async(path)=>({ok:true,json:async()=>path==='/api/me'?{user:{id:5,role:'admin'}}:{userId:5,admin:true,enrolled:true,verified:true,enrollmentVersion:'pending-version'}})};
 vm.createContext(sandbox);
 vm.runInContext(security.match(/<script>([\s\S]*?)<\/script>/)[1].replace(" import {onMount} from 'svelte';",''),sandbox);
 vm.runInContext("user={id:5,role:'admin'};pending={enrollmentId:'pending-version'};saved=true;otp='123456';",sandbox);
 await sandbox.load();
 assert.equal(vm.runInContext('data.enrolled&&!pending&&!saved&&!otp',sandbox),true);
 assert.match(vm.runInContext('message',sandbox),/绑定成功/);
});
