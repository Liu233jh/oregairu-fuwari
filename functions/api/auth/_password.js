// Cloudflare Workers hosted WebCrypto currently caps PBKDF2 at 100,000 iterations.
// Domain-separated keyed pre-hash protects a D1-only leak; never persist the pepper.
// Keep the scheme version explicit so it can migrate to Argon2id / stronger KDF later.
import {rand} from '../_lib.js';
const enc=new TextEncoder();
const scheme='pbkdf2-sha256-peppered-v1';
const iterations=100000;
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
export const validPassword=p=>typeof p==='string'&&[...p].length>=15&&[...p].length<=128&&enc.encode(p).length<=512;
const parse=s=>{const m=typeof s==='string'&&s.match(/^pbkdf2-sha256-peppered-v1\$100000\$([0-9a-f]{32})\$([0-9a-f]{64})$/);return m?{salt:m[1],digest:m[2]}:null};
async function derive(password,salt,pepper){
 const hk=await crypto.subtle.importKey('raw',enc.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const pre=await crypto.subtle.sign('HMAC',hk,enc.encode(JSON.stringify(['oregairu-password-v1',password])));
 const key=await crypto.subtle.importKey('raw',pre,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:unhex(salt),iterations},key,256));
}
export async function hashPassword(password,pepper){
 if(!validPassword(password)||!pepper)throw new Error('invalid password settings');
 const salt=rand(16);
 return [scheme,iterations,salt,await derive(password,salt,pepper)].join('$');
}
export async function verifyPassword(password,stored,pepper){
 if(!validPassword(password)||!pepper)return false;
 const p=parse(stored), salt=p?.salt||'00000000000000000000000000000000';
 const candidate=unhex(await derive(password,salt,pepper));
 const expected=unhex(p?.digest||'0'.repeat(64));
 let equal;
 if(typeof crypto.subtle.timingSafeEqual==='function')equal=crypto.subtle.timingSafeEqual(candidate,expected);
 else {let diff=0;for(let i=0;i<32;i++)diff|=candidate[i]^expected[i];equal=diff===0;}
 return !!p&&equal;
}
