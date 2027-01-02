export function quoteId(id: string): string { return id.replace(/\.md$/i, ""); }
export type Provenance = {
 status: "verified" | "edition" | "pending" | "paraphrase" | "duplicate";
 reason: string;
 sourceUrl?: string;
 sourceLabel?: string;
 location?: string;
 duplicateOf?: string;
 matchType?: "exact" | "variant";
 /** Editorial scene/speaker confirmation via attributed secondary sources only. */
 attributionReviewed?: boolean;
 excerpt?: boolean;
 episodeKey?: string;
 reviewCandidate?: string;
};
export type QuoteItem = {
 id: string;
 i: number;
 text: string;
 char: string;
 charName: string;
 themes: string[];
 featured: boolean;
 note: string;
 volume: number;
 provenance?: Provenance;
};
export const provenanceStatuses = ["verified", "edition", "pending", "paraphrase", "duplicate"] as const;
export type ProvenanceStatus = typeof provenanceStatuses[number];
export type ProvenanceFilter = ProvenanceStatus | "all";
const labels = {verified:"官方出处已核",edition:"民间译本已核",pending:"出处待核",paraphrase:"疑似意译 / 整理",duplicate:"重复条目"} as const;
export function provenanceStatus(p?: Provenance): ProvenanceStatus {
 return provenanceStatuses.includes(p?.status as ProvenanceStatus) ? p!.status : "pending";
}
export function provenanceFilter(value: string | null): ProvenanceFilter {
 return provenanceStatuses.includes(value as ProvenanceStatus) ? value as ProvenanceStatus : "all";
}
export function provenanceLabel(p?: Provenance) {
 if(provenanceStatus(p)==="pending"&&p?.excerpt)return "短摘 · 原典待核";
 if(provenanceStatus(p)==="pending"&&p?.attributionReviewed)return "角色已复核 · 原典待核";
 return labels[provenanceStatus(p)];
}
export function quoteAttributionPending(p?: Provenance) {
 return !["verified","edition"].includes(provenanceStatus(p))&&!p?.attributionReviewed;
}
export function countProvenance(items: readonly {provenance?: Provenance}[]): Record<ProvenanceStatus, number> {
 const counts = {verified:0,edition:0,pending:0,paraphrase:0,duplicate:0};
 for (const item of items) counts[provenanceStatus(item.provenance)]++;
 return counts;
}
export function sourceDetails(p?: Provenance) { return [p?.sourceLabel, p?.location].filter(Boolean).join(" · "); }
export function sourceLink(p?: Provenance) { try { const u=new URL(p?.sourceUrl||"");return u.protocol==="https:"?u.href:""; } catch { return ""; } }
