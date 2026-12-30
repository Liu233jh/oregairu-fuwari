<script lang="ts">
 /** Locally hosted member photos only. No trackers or arbitrary external images. */
 export let avatarUrl:string|undefined|null=undefined;
 export let nickname:string|undefined|null=undefined;
 export let size='2.6rem';
 export let preview=false;
 export let eager=false;
 let failed='';
 const preset=/^\/avatars\/(?:club|yukino|yui|iroha|hachiman|komachi|hiratsuka|haruno(?:-v[23])?|hayama|totsuka|miura|ebina|kawasaki)\.webp$/;
 const localAvatar=/^\/api\/avatar\?id=[1-9]\d*&v=[a-f0-9]{32}$/;
 const dataImage=/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/;
 $: preferred=typeof avatarUrl==='string'&&(preset.test(avatarUrl)||localAvatar.test(avatarUrl)||(preview&&dataImage.test(avatarUrl)&&avatarUrl.length<=82000))?avatarUrl:'/avatars/club.webp';
 let fallbackFailed=false;
 $: shown=failed===preferred?('/avatars/club.webp'===preferred||fallbackFailed?'':'/avatars/club.webp'):preferred;
 function imageFailed(source:string){if(failed===preferred&&source==='/avatars/club.webp')fallbackFailed=true;else if(source===preferred){failed=source;if(source==='/avatars/club.webp')fallbackFailed=true}}
</script>
<span class="member-avatar" style:--avatar-size={size} aria-hidden="true">
 {#if shown}
  {#key shown}<img src={shown} alt="" width="192" height="192" decoding="async" loading={eager?'eager':'lazy'} referrerpolicy="no-referrer" on:error={()=>imageFailed(shown)}/>{/key}
 {:else}<span>{Array.from(nickname||'奉')[0]}</span>{/if}
</span>
<style>
 .member-avatar{width:var(--avatar-size);height:var(--avatar-size);aspect-ratio:1;flex:none;display:inline-grid;place-items:center;position:relative;overflow:hidden;vertical-align:middle;border-radius:50%;background:var(--action-bg);color:var(--action-fg);border:1px solid color-mix(in oklab,var(--primary) 24%,var(--line-divider));font-weight:800;font-size:calc(var(--avatar-size)*.42);isolation:isolate}
 img{width:100%;height:100%;object-fit:cover;display:block}
</style>
