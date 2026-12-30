// Chromium's canvas encoder may add a VP8X header and an ICC color profile.
// Transmit only the single static image chunk: no animation, alpha-container,
// color profile or source metadata can reach the public avatar endpoint.
export function stripCanvasWebP(input){
 const a=input instanceof Uint8Array?input:new Uint8Array(input);
 if(a.length<26||a.length>2*1024*1024)throw Error('头像编码格式异常，请重新选择。');
 const d=new DataView(a.buffer,a.byteOffset,a.byteLength), tag=(o,n)=>String.fromCharCode(...a.subarray(o,o+n));
 if(tag(0,4)!=='RIFF'||tag(8,4)!=='WEBP'||d.getUint32(4,true)!==a.length-8)throw Error('头像编码格式异常，请重新选择。');
 let img=null,offset=12;
 while(offset+8<=a.length){
  const name=tag(offset,4),size=d.getUint32(offset+4,true),end=offset+8+size+(size&1);
  if(size<1||end>a.length)throw Error('头像编码格式异常，请重新选择。');
  if(name==='VP8 '||name==='VP8L'){
   if(img)throw Error('请选择静态头像。');
   img=a.subarray(offset,end);
  }else if(name==='VP8X'){
   // Extended container header is accepted only for a nonanimated single
   // image. The fresh opaque canvas itself has no external alpha plane.
   if(size!==10||(a[offset+8]&0x12)!==0)throw Error('请选择静态头像。');
  }else if(!['ICCP','EXIF','XMP '].includes(name))throw Error('请选择静态头像。');
  offset=end;
 }
 if(!img||offset!==a.length)throw Error('头像编码格式异常，请重新选择。');
 const out=new Uint8Array(12+img.length),v=new DataView(out.buffer);
 out.set([82,73,70,70],0);v.setUint32(4,out.length-8,true);out.set([87,69,66,80],8);out.set(img,12);
 return out;
}
