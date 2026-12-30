<script lang="ts">
 import icons from "../data/local-icons.json";
 export let icon: keyof typeof icons;
 let className = "";
 export { className as class };
 $: data = icons[icon];
</script>
{#if data}
 <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"
  class={className} viewBox={`0 0 ${data.width} ${data.height}`}
  width={`${data.width/data.height}em`} height="1em">
  {@html data.body}
 </svg>
{/if}
