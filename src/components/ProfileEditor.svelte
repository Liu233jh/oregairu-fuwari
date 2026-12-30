<script>
 import {onMount,tick} from 'svelte';
 import MemberAvatar from './MemberAvatar.svelte';
 import {stripCanvasWebP} from '../scripts/avatar-webp.mjs';
 export let user=null;
 const presets=[['club','奉仕部'],['yukino','雪乃'],['yui','结衣'],['iroha','一色'],['hachiman','八幡'],['komachi','小町'],['hiratsuka','平冢静'],['haruno','阳乃'],['hayama','叶山'],['totsuka','户冢'],['miura','三浦'],['ebina','海老名'],['kawasaki','川崎']];
 const keys=new Set(presets.map(p=>p[0]));
 const SIZE=192, MAX_BYTES=60*1024, INPUT_LIMIT=12*1024*1024, MAX_PIXELS=40_000_000;
 let opened=false,loading=false,busy=false,processing=false,profile=null,nickname='',avatarKey='club',customImage='',error='',field='',success='',epoch=0,imageEpoch=0,editorId=null,fileInput,entry,nameInput;
 let alive=false;
 const fallback='/avatars/club.webp';
 const presetPath=key=>'/avatars/'+(key==='haruno'?'haruno-v3':key)+'.webp';
 $: avatarUrl=avatarKey==='custom'?(customImage||profile?.avatarUrl||fallback):presetPath(keys.has(avatarKey)?avatarKey:'club');
 const graphemes=s=>{try{return [...new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(s)].length}catch{return Array.from(s).length}};
 $: length=graphemes(nickname.trim());
 $: changed=!!profile&&(nickname.trim()!==profile.nickname||avatarKey!==profile.avatarKey||!!customImage);
 // A real account change invalidates every submitted/read draft immediately.
 $: if(opened&&user?.id!==editorId){close(false);}
 async function json(r){try{return await r.json()}catch{return {error:'服务器返回了异常内容，请稍后重试。'}}}
 async function open(){
  if(!user||loading||busy)return;
  const id=user.id, token=++epoch;
  opened=true;editorId=id;success='';error='';field='';loading=true;profile=null;customImage='';nickname='';avatarKey='club';
  if(user.profileEditable===true){
   profile={...user};nickname=profile.nickname||'';avatarKey=keys.has(profile.avatarKey)||profile.avatarKey==='custom'?profile.avatarKey:'club';
   loading=false;await tick();nameInput?.focus();return;
  }
  try {
   const r=await fetch('/api/profile',{cache:'no-store'}),d=await json(r);
   if(!alive||token!==epoch||user?.id!==id)return;
   if(!r.ok||d.user?.id!==id||d.profileAvailable===false)throw Error(d.error||'当前资料暂不可用，请刷新页面后重试。');
   profile=d.user;nickname=profile.nickname||'';avatarKey=keys.has(profile.avatarKey)||profile.avatarKey==='custom'?profile.avatarKey:'club';
  }catch(e){if(alive&&token===epoch)error=e.message||'无法读取个人资料。'}
  finally{if(alive&&token===epoch){loading=false;await tick();nameInput?.focus();}}
 }
 function close(restoreFocus=true){
  ++epoch;++imageEpoch;opened=false;editorId=null;profile=null;nickname='';avatarKey='club';customImage='';error='';field='';loading=false;busy=false;processing=false;
  if(fileInput)fileInput.value='';
  if(restoreFocus)tick().then(()=>entry?.focus());
 }
 function selectPreset(key){if(busy||processing||!keys.has(key))return;avatarKey=key;customImage='';error='';field='';if(fileInput)fileInput.value=''}
 function selectSavedCustom(){if(!profile?.customAvatar&&!profile?.avatarUrl?.startsWith('/api/'))return;avatarKey='custom';customImage='';error='';field='';if(fileInput)fileInput.value=''}
 async function loadImage(file){
  // Decode in an ephemeral object URL. Canvas draws only pixels and emits
  // a fresh 192×192 WebP; EXIF and source metadata are not uploaded.
  const objectUrl=URL.createObjectURL(file);
  try{
   const image=new Image();image.decoding='async';image.src=objectUrl;
   await image.decode();
   return image;
  }finally{URL.revokeObjectURL(objectUrl)}
 }
 function toWebp(canvas,quality){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob&&blob.type==='image/webp'?resolve(blob):reject(Error('当前浏览器无法生成 WebP 头像，请使用内置头像或更新浏览器。')),'image/webp',quality))}
 function blobData(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('照片读取失败。'));reader.readAsDataURL(blob)})}
 async function chooseFile(e){
  const input=e.currentTarget,file=input.files?.[0];input.value='';
  if(!file||busy||processing)return;
  const token=++imageEpoch,account=editorId;
  processing=true;error='';field='';let image;
  try{
   if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择 JPG、PNG 或 WebP 照片。');
   if(file.size>INPUT_LIMIT||file.size<1)throw Error('原图请控制在 12 MB 以内。');
   image=await loadImage(file);
   if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>MAX_PIXELS)throw Error('照片尺寸过大，请先缩小照片。');
   if(!alive||token!==imageEpoch||editorId!==account)return;
   const canvas=document.createElement('canvas');canvas.width=SIZE;canvas.height=SIZE;
   const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('当前浏览器无法处理照片。');
   ctx.fillStyle='#f0ede9';ctx.fillRect(0,0,SIZE,SIZE);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
   const side=Math.min(image.naturalWidth,image.naturalHeight);
   ctx.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,SIZE,SIZE);
   let blob;
   for(const q of [.88,.76,.62,.46,.32,.2]){
    const encoded=await toWebp(canvas,q);
    const stripped=stripCanvasWebP(await encoded.arrayBuffer());
    blob=new Blob([stripped],{type:'image/webp'});
    if(blob.size<=MAX_BYTES)break;
   }
   if(!blob||blob.size>MAX_BYTES)throw Error('头像压缩后仍过大，请换一张照片。');
   const data=await blobData(blob);
   if(!alive||token!==imageEpoch||editorId!==account)return;
   // The new image exists only in this local preview until Save is pressed.
   avatarKey='custom';customImage=data;success='';
  }catch(e){if(alive&&token===imageEpoch&&editorId===account){error=e.message||'无法读取照片，请换一张。';field='avatar';}}
  finally{if(alive&&token===imageEpoch&&editorId===account)processing=false;}
 }
 async function save(){
  if(!profile||!changed||busy||processing)return;
  error='';field='';
  if(nickname.trim()!==profile.nickname&&(length<2||length>20)){field='nickname';error='请填写 2–20 个字符的昵称。';nameInput?.focus();return}
  const id=editorId,token=epoch;busy=true;
  try{
   const r=await fetch('/api/profile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({expectedUserId:id,nickname:nickname.trim(),avatarKey,...(customImage?{customImage}:{})})});
   const d=await json(r);
   if(!alive||token!==epoch||user?.id!==id)return;
   if(!r.ok||d.user?.id!==id){field=d.field||'';error=d.error||'未能确认资料是否保存，请重试。';return;}
   // Dedicated profile event: identity/permission unchanged; don't reopen auth or
   // discard other open forms. Only consumers matching this ID update themselves.
   window.dispatchEvent(new CustomEvent('oregairu:profile',{detail:{user:d.user}}));
   close();success='资料已保存。新的昵称和头像会显示在评论与留言中。';
  }catch{if(alive&&token===epoch&&user?.id===id)error='网络异常，未能确认保存状态。可关闭后重新打开检查。';}
  finally{if(alive&&token===epoch)busy=false;}
 }
 onMount(()=>{alive=true;return()=>{alive=false;++epoch;++imageEpoch}});
</script>
<div class="profile-editor">
 <div class="editor-toggle">
  <button class="edit-button" type="button" bind:this={entry} aria-expanded={opened} on:click={()=>opened?close():open()} disabled={busy}>{opened?'收起资料编辑':'✎ 编辑昵称与头像'}</button>
  {#if success}<span class="save-notice" role="status">{success}</span>{/if}
 </div>
 {#if opened}
  <section class="editor-paper" aria-labelledby="profile-editor-title">
   <header><div><p class="eyebrow">MEMBER CARD / PROFILE</p><h2 id="profile-editor-title">我的奉仕部名片</h2></div><button type="button" class="close-btn" aria-label="取消资料编辑" disabled={busy} on:click={()=>close()}>×</button></header>
   {#if loading}<p role="status" class="muted">正在读取你的资料…</p>
   {:else if profile}
    <form on:submit|preventDefault={save} novalidate>
     <div class="preview-card">
      <div class="preview-main"><MemberAvatar {avatarUrl} {nickname} size="4.5rem" preview={true} eager={true}/><div><span class="preview-label">名片预览 · PUBLIC PROFILE</span><strong>{nickname.trim()||'你的昵称'}</strong>{#if user?.role==='admin'}<span class="staff">站长</span>{/if}</div></div>
      <label class="nickname-label" for="profile-nickname">昵称 <span>{length}/20</span><input id="profile-nickname" bind:this={nameInput} type="text" bind:value={nickname} maxlength="160" placeholder="你的笔名" aria-invalid={field==='nickname'} autocomplete="nickname" disabled={busy} on:input={()=>{error='';field=''}}/></label>
     </div>
     <p class="privacy-note">昵称和头像会公开显示在评论与留言中，邮箱不会公开。请不要使用含住址、证件号码等敏感信息的照片，也不要冒用他人的照片或身份。</p>
     <h3>选择喜欢的角色头像 <small>任选其一</small></h3>
     <div class="avatar-grid" data-image-cohort aria-label="内置头像">
      {#each presets as [key,label]}
       <button type="button" class="avatar-option" class:selected={avatarKey===key} aria-pressed={avatarKey===key} disabled={busy||processing} on:click={()=>selectPreset(key)}><MemberAvatar avatarUrl={presetPath(key)} nickname={label} size="3.15rem" eager={true}/><span>{label}</span>{#if avatarKey===key}<span class="selected-mark" aria-hidden="true">✓</span>{/if}</button>
      {/each}
     </div>
     <div class="upload-box">
      <div><h3>或上传自己的头像</h3><p>支持 JPG、PNG、WebP（原图 ≤ 12 MB）。自动居中裁剪为 192 × 192，压缩并移除原图元数据；保存前仅在本机预览。</p></div>
      <div class="upload-controls">
       <input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp" bind:this={fileInput} on:change={chooseFile} disabled={busy||processing} class="file-field" tabindex="-1" aria-hidden="true"/>
       <button class="secondary" type="button" disabled={busy||processing} on:click={()=>fileInput?.click()}>{processing?'正在处理…':customImage?'更换预览照片':'选择照片'}</button>
       {#if profile.customAvatar&&(avatarKey!=='custom'||customImage)}<button class="secondary" type="button" disabled={busy||processing} on:click={selectSavedCustom}>保留原照片</button>{/if}
       {#if avatarKey==='custom'}<button class="secondary" type="button" disabled={busy||processing} on:click={()=>selectPreset('club')}>使用默认头像</button>{/if}
      </div>
      {#if customImage}<p class="preview-info" role="status">照片已生成预览，尚未上传。确认保存后将成为公开头像。</p>{/if}
     </div>
     {#if error}<p class="form-error" role="alert">{error}</p>{/if}
     <footer><span>更改只影响你的公开显示资料。</span><div><button class="secondary" type="button" disabled={busy} on:click={()=>close()}>取消</button><button class="primary" type="submit" disabled={busy||processing||!changed}>{busy?'正在保存…':'确认保存'}</button></div></footer>
    </form>
   {:else}
    <p class="form-error" role="alert">{error||'无法读取个人资料，请重试。'}</p><button class="secondary" type="button" on:click={open}>重新读取</button>
   {/if}
  </section>
 {/if}
</div>
