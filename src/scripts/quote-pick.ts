/** Role pages are a reading guide, not an authority on unverified quotations. */
import provenance from "../data/quote-provenance.json";
import {isCuratedQuoteId} from "./quote-curation";
import { quoteId, type Provenance } from "./quote-provenance";
export { quoteId };
const audit = provenance as Record<string, Provenance>;

export interface QuoteLike {
 id?: string;
 data: { character: string; featured?: boolean; score?: number; order: number; text?: string };
}
export function quoteAudit(q: QuoteLike): Provenance {
 return (q.id && audit[quoteId(q.id)]) || {status:"pending",reason:"出处尚未核对。"};
}
function eligible(q: QuoteLike) {
 const status=quoteAudit(q).status;
 return !!q.id && isCuratedQuoteId(quoteId(q.id)) && (status==="verified" || status==="edition" || status==="pending");
}
/** Verified original evidence comes first. Legacy editorial scores may order only
 * the explicitly unverified candidates; they are never evidence of attribution. */
export function pickTopQuotes<T extends QuoteLike>(quotes: T[], char: string, n=6): T[] {
 return quotes.filter(q=>q.data.character===char&&eligible(q)).sort((a,b)=>{
  const rank=(q:QuoteLike)=>quoteAudit(q).status==="verified"?2:quoteAudit(q).status==="edition"?1:0;
  const verified=rank(b)-rank(a);
  if(verified)return verified;
  const editorial=Number(!!b.data.featured)-Number(!!a.data.featured);
  if(editorial)return editorial;
  const score=(b.data.score??0)-(a.data.score??0);
  if(score)return score;
  return Math.abs((a.data.text?.length??30)-30)-Math.abs((b.data.text?.length??30)-30)||a.data.order-b.data.order;
 }).slice(0,n);
}
export function countQuotes(quotes: QuoteLike[],char:string) {return quotes.filter(q=>q.data.character===char&&eligible(q)).length;}
