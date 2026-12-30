import {cookie,sha256} from './_lib.js';

// A deliberately restricted identity primitive for features already permitted to
// ordinary signed-in members (including MFA-pending admins). Never use this for
// a role-dependent or verified-email-only operation. Those must call currentUser
// and the appropriate privilege check. A real users JOIN is required even on
// older databases where deleting an account may leave an orphaned session row.
export async function interactionSession(request){
 const token=cookie(request,'session');
 return token&&/^[0-9a-f]{64}$/.test(token)?sha256(token):null;
}
const identitySQL="SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now')";
export function interactionActor(hash,expected,required=false){
 const constrained=required||expected!==undefined;
 // Preserve strict JS account-id matching: string, null, object, or omitted
 // required claims cannot match a numeric user_id through SQLite coercion.
 return {sql:identitySQL+(constrained?' AND u.id=?':''),args:constrained?[hash,Number.isSafeInteger(expected)?expected:null]:[hash]};
}
export const identityResult=result=>result?.results?.[0]?.id??null;
