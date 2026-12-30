<script>
 import {renderOnlineMarkdown} from '../scripts/online-markdown';
 export let content='';
 $: html=renderOnlineMarkdown(content);
</script>
<!-- Markdown-it is configured with html:false and validated links/images.
     This component is deliberately shared by preview and public article. -->
<div class="online-markdown">{@html html}</div>
<style>
 .online-markdown{font-size:inherit;line-height:1.9;overflow-wrap:anywhere;min-width:0}
 .online-markdown :global(p){margin:0 0 1rem;line-height:inherit}
 .online-markdown :global(h2),.online-markdown :global(h3),.online-markdown :global(h4){font-weight:800;line-height:1.4;scroll-margin-top:4.75rem;margin:1.55rem 0 .65rem}
 .online-markdown :global(h2){font-size:1.48rem}.online-markdown :global(h3){font-size:1.27rem}.online-markdown :global(h4){font-size:1.1rem}
 .online-markdown :global(a){color:var(--accent-ink);font-weight:650;text-decoration:underline;text-underline-offset:.2em}
 .online-markdown :global(blockquote){border-inline-start:3px solid var(--primary);background:var(--btn-regular-bg);border-radius:.35rem;padding:.65rem .9rem;margin:.85rem 0}
 .online-markdown :global(blockquote p:last-child){margin-bottom:0}
 .online-markdown :global(ul),.online-markdown :global(ol){padding-inline-start:1.35rem;margin:0 0 1rem;list-style:disc}
 .online-markdown :global(ol){list-style:decimal}
 .online-markdown :global(li){line-height:inherit;margin:.18rem 0}
 .online-markdown :global(li p){margin:.15rem 0}
 .online-markdown :global(code){font-family:ui-monospace,monospace;font-size:.88em;background:var(--btn-regular-bg);border-radius:.25rem;padding:.12em .3em;overflow-wrap:anywhere}
 .online-markdown :global(pre){max-width:100%;overflow:auto;white-space:pre;background:var(--btn-regular-bg);border:1px solid var(--line-divider);padding:.8rem;border-radius:.5rem;margin:.75rem 0;font-size:.86em;line-height:1.65}
 .online-markdown :global(pre code){padding:0;background:none;white-space:pre;overflow-wrap:normal}
 .online-markdown :global(table){max-width:100%;display:block;overflow-x:auto;border-collapse:collapse;margin:.75rem 0;font-size:.88em}
 .online-markdown :global(th),.online-markdown :global(td){padding:.38rem .65rem;border:1px solid var(--line-divider);text-align:start;min-width:4rem}
 .online-markdown :global(th){background:var(--btn-regular-bg)}
 .online-markdown :global(img){display:block;object-fit:contain;max-width:100%;height:auto;border-radius:.45rem;margin:.75rem auto}
 .online-markdown :global(hr){border:0;border-top:1px solid var(--line-divider);margin:1.4rem 0}
 .online-markdown :global(.online-image-placeholder){color:var(--text-75);font-size:.8em;display:inline-block;line-height:1.45}
 .online-markdown :global(del){text-decoration:line-through}
</style>
