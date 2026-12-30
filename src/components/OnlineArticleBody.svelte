<script>
 import {renderOnlineMarkdown} from '../scripts/online-markdown';
 export let content='';
 $: html=renderOnlineMarkdown(content);
</script>
<!-- Markdown-it is configured with html:false and validated links/images.
     This component is deliberately shared by preview and public article. -->
<div class="online-markdown">{@html html}</div>
