export function escapeHtml(s: string): string {
 return s.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] as string));
}
/** Find matches in source text before escaping. Searching the escaped string
 * can highlight the middle of &amp;/&lt; and corrupt punctuation or entities. */
export function highlightQuote(text: string, keyword: string): string {
 if (!keyword) return escapeHtml(text);
 const literal=keyword.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const matches=text.matchAll(new RegExp(literal,'gi'));
 let cursor=0,out='';
 for(const match of matches){const i=match.index??cursor;out+=escapeHtml(text.slice(cursor,i))+'<mark class="q-mark">'+escapeHtml(match[0])+'</mark>';cursor=i+match[0].length;}
 return out+escapeHtml(text.slice(cursor));
}
