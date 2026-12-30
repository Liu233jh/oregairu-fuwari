// TOTP (RFC 6238 SHA-1/30s/six digits) and independent encrypted storage.
// No external authenticator/QR service sees the enrollment secret.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const hex = bytes => [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g)||[],x=>parseInt(x,16));
export const keyConfigured = key => typeof key==='string' && /^[0-9a-f]{64}$/i.test(key) && !/^(.)\1{63}$/i.test(key);
export const equal = (a,b) => {
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let diff=0; for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
};
export function encodeBase32(bytes) {
 let bits=0,value=0,output='';
 for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){bits-=5;output+=alphabet[(value>>>bits)&31]}}
 if(bits)output+=alphabet[(value<<(5-bits))&31];return output;
}
export function decodeBase32(value) {
 if(typeof value!=='string'||!value||!/^[A-Z2-7]+$/.test(value))throw Error('invalid base32');
 let bits=0,buffer=0;const bytes=[];
 for(const char of value){buffer=(buffer<<5)|alphabet.indexOf(char);bits+=5;if(bits>=8){bits-=8;bytes.push((buffer>>>bits)&255)}}
 return Uint8Array.from(bytes);
}
export const newSecret=()=>encodeBase32(crypto.getRandomValues(new Uint8Array(20)));
export async function totp(secret,step) {
 if(!Number.isSafeInteger(step)||step<0)throw Error('invalid step');
 const counter=new ArrayBuffer(8);new DataView(counter).setBigUint64(0,BigInt(step));
 const hk=await crypto.subtle.importKey('raw',decodeBase32(secret),{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',hk,counter)),offset=bytes.at(-1)&15;
 const value=new DataView(bytes.buffer).getUint32(offset)&0x7fffffff;
 return String(value%1000000).padStart(6,'0');
}
export async function matchingStep(secret,code,now=Math.floor(Date.now()/1000)) {
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return -1;
 const step=Math.floor(now/30);let found=-1;
 // Check each of the three adjacent windows; persist the largest accepted step.
 for(const i of [step-1,step,step+1])if(i>=0&&equal(await totp(secret,i),code))found=i;
 return found;
}
async function aes(key) {
 if(!keyConfigured(key))throw Error('MFA key unavailable');
 return crypto.subtle.importKey('raw',unhex(key),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
const associated=(uid,version)=>encoder.encode(JSON.stringify(['spring-admin-totp-v1',uid,version]));
export async function encryptSecret(secret,key,uid,version){
 const iv=crypto.getRandomValues(new Uint8Array(12)), encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:associated(uid,version)},await aes(key),encoder.encode(secret));
 return 'v1.'+hex(iv)+'.'+hex(encrypted);
}
export async function decryptSecret(value,key,uid,version) {
 if(typeof value!=='string'||!/^v1\.[0-9a-f]{24}\.[0-9a-f]{96}$/.test(value))throw Error('invalid protected key');
 const [,iv,cipher]=value.split('.');
 return decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(iv),additionalData:associated(uid,version)},await aes(key),unhex(cipher)));
}
export const newRecoveryCodes=()=>Array.from({length:8},()=>hex(crypto.getRandomValues(new Uint8Array(16))).match(/.{1,8}/g).join('-'));
export const normalizeRecovery=value=>typeof value==='string'?value.toLowerCase().replace(/[\s-]+/g,''):'';
export async function recoveryHash(value,key,uid,version) {
 const normalized=normalizeRecovery(value);
 if(!/^[0-9a-f]{32}$/.test(normalized)||!keyConfigured(key))return '';
 const hmac=await crypto.subtle.importKey('raw',unhex(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',hmac,encoder.encode(JSON.stringify(['spring-admin-recovery-v1',uid,version,normalized]))));
}
export const recoveryList=row=>{try{const values=JSON.parse(row?.recovery_hashes||'[]');return Array.isArray(values)?values.filter(x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)):[]}catch{return []}};
export const adminKey=env=>env.ADMIN_MFA_KEY;
export const hasAdminKey=env=>keyConfigured(adminKey(env));
