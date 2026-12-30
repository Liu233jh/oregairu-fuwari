// Assemble the two full-length silent source clips at build time. The parts are
// repository storage only; browsers receive a single native fast-start MP4.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const root=new URL('../',import.meta.url);
const clips=[
 ['rain-motion-hd.mp4',4,'80a77b33b7bc7d44422d9d193f2d25d517ead19a881a57fe49ad29230adffa64'],
 ['rain-motion-mobile-hd.mp4',3,'f88309bf329e7c92ee24c444d2afd3ea66021138b5a33caef9c938d4387bc895'],
];
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
for(const [name,count,sha] of clips){
 const target=new URL('public/hero-wallpapers/v1/'+name, root);
 if(existsSync(target)&&digest(readFileSync(target))===sha)continue;
 const bytes=Buffer.concat(Array.from({length:count},(_,i)=>readFileSync(new URL('assets-src/wallpaper-video/'+name+'.part-'+String(i).padStart(2,'0'),root))));
 if(digest(bytes)!==sha)throw Error('Wallpaper media checksum failed: '+name);
 writeFileSync(target,bytes);
}
