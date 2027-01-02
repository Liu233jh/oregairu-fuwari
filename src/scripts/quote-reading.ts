import type { QuoteItem } from "./quote-provenance";

/** Primary cast is shown first in the reader's role index, not by source status. */
export const primaryQuoteRoles = ["hachiman", "yukino", "yui", "iroha"] as const;
export const quoteRoleNames = {
 hachiman:"比企谷八幡",yukino:"雪之下雪乃",yui:"由比滨结衣",iroha:"一色彩羽",
 komachi:"比企谷小町",hiratsuka:"平冢静",haruno:"雪之下阳乃",hayama:"叶山隼人",
 totsuka:"户冢彩加",miura:"三浦优美子",ebina:"海老名姬菜",kawasaki:"川崎沙希"
} as const;
export const quoteRoles = Object.freeze(Object.keys(quoteRoleNames) as (keyof typeof quoteRoleNames)[]);
const portraitKeys = new Set<string>(["club",...quoteRoles]);
export function quoteAvatarPath(role: string): string | null {
	const key = role==="all"?"club":role;
	if(!portraitKeys.has(key)) return null;
	return "/avatars/"+(key==="haruno"?"haruno-v3":key)+".webp";
}
export function quoteReadingScope(params: URLSearchParams): "all" | "favorites" {
	const fav=params.get("fav");
	return params.get("scope")==="favorites" || (fav!==null && !["0","false","no"].includes(fav.toLowerCase())) ? "favorites" : "all";
}
/**
 * Keep an individual role's existing evidence preference (verified, edition, pending),
 * then editorial featured and original
 * index, while making the unfiltered archive a cast-led reading list. Two entries
 * per lead in each round, followed by one supporting voice. Retired records never
 * enter this presentation function. Provenance remains attached to each item.
 */
export function sortQuoteReadingOrder(items: readonly QuoteItem[]): QuoteItem[] {
	const queues=new Map<string, QuoteItem[]>();
	const rank=(quote:QuoteItem)=>quote.provenance?.status==="verified"?0:quote.provenance?.status==="edition"?1:2;
	const sorted=[...items].sort((a,b)=>rank(a)-rank(b)||Number(b.featured)-Number(a.featured)||a.i-b.i);
	for(const quote of sorted){
		const list=queues.get(quote.char)||[];
		list.push(quote);
		queues.set(quote.char,list);
	}
	const primary=primaryQuoteRoles.filter(role=>queues.has(role));
	const secondary=[...queues.keys()].filter(role=>!primaryQuoteRoles.some(r=>r===role))
		.sort((a,b)=>(a==="unknown"?1:b==="unknown"?-1:queues.get(b)!.length-queues.get(a)!.length)||a.localeCompare(b));
	let secondaryIndex=0;
	const result: QuoteItem[]=[];
	while(result.length<items.length){
		for(const role of primary){const entries=queues.get(role)!;result.push(...entries.splice(0,2));}
		for(let attempts=0;attempts<secondary.length;attempts++){
			const role=secondary[secondaryIndex++%secondary.length],entries=queues.get(role)!;
			if(entries.length){result.push(entries.shift()!);break;}
		}
	}
	return result;
}
