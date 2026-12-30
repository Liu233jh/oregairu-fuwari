import MarkdownIt from 'markdown-it';

// Render only Markdown's own element grammar; never accept embedded HTML,
// executable protocols, or an external image that would be fetched during a
// private preview. Both the public reader and editor use this exact renderer.
const md = new MarkdownIt({html:false,linkify:false,typographer:false,breaks:true});
const originalValidate=md.validateLink.bind(md);
md.validateLink=(href)=>{
 const value=String(href).trim();
 if(!originalValidate(value)||!value||/^\/\/|^\\|[\u0000-\u001f\u007f]|%(?:0[ad]|00)/i.test(value))return false;
 const scheme=value.match(/^([a-z][a-z\d+.-]*):/i);
 return !scheme||/^(https?|mailto)$/i.test(scheme[1]);
};
const renderLink=md.renderer.rules.link_open||((tokens,i,options,_env,renderer)=>renderer.renderToken(tokens,i,options));
md.renderer.rules.link_open=(tokens,i,options,env,renderer)=>{
 const href=tokens[i].attrGet('href')||'';
 if(/^https?:\/\//i.test(href)){tokens[i].attrSet('rel','noopener noreferrer');tokens[i].attrSet('target','_blank');}
 return renderLink(tokens,i,options,env,renderer);
};
const rendererImage=md.renderer.rules.image;
md.renderer.rules.image=(tokens,i,options,env,renderer)=>{
 const token=tokens[i],src=token.attrGet('src')||'';
 // Only a local raster file path, never //, a fetchable endpoint, a query,
 // traversal/encoded separators, a data URL, or a remote tracker.
 const allowed=/^\/(?!\/|api(?:\/|$))[a-z0-9_\/-][a-z0-9_.\/-]*\.(?:png|jpe?g|webp|avif|gif)$/i.test(src)&&!src.split('/').includes('..');
 if(!allowed)return '<span class="online-image-placeholder">[图片未嵌入：'+md.utils.escapeHtml(token.content||'仅支持站内静态图片')+']</span>';
 token.attrSet('loading','lazy');token.attrSet('decoding','async');token.attrSet('referrerpolicy','no-referrer');
 return rendererImage?rendererImage(tokens,i,options,env,renderer):renderer.renderToken(tokens,i,options);
};
function legacyAnchors(source:string):Map<number,string>{
 // The old reader assigned IDs from blank-line-separated blocks. Preserve
 // those links where the old parser had a heading at the beginning of a block.
 const ids=new Map<number,string>();let start=0,line=0,block=1;
 const remember=(end:number)=>{if(/^#{1,4}[ \t]+[^\n]+/.test(source.slice(start,end)))ids.set(line,'online-section-'+block)};
 const delimiter=/\n\s*\n/g;
 for(let match=delimiter.exec(source);match;match=delimiter.exec(source)){
  remember(match.index);line+=(source.slice(start,delimiter.lastIndex).match(/\n/g)||[]).length;start=delimiter.lastIndex;block++;
 }
 remember(source.length);return ids;
}
md.core.ruler.after('block','online_heading_ids',state=>{
 const old=legacyAnchors(state.src);let seq=0;
 for(const token of state.tokens){
  if(token.type==='heading_open'){
   const existing=token.map?old.get(token.map[0]):undefined;
   token.tag='h'+Math.max(2,Math.min(4,Number(token.tag.slice(1))||2));
   token.attrSet('id',existing||'online-heading-'+(++seq));
  }else if(token.type==='heading_close')token.tag='h'+Math.max(2,Math.min(4,Number(token.tag.slice(1))||2));
 }
});
export function renderOnlineMarkdown(content:string):string{
 return md.render(String(content||'').replace(/\r\n?/g,'\n'));
}
