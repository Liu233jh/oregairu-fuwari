import { articleDate, articleSortTime } from "./article-date.ts";

export type ArchiveEntry = {
	slug: string;
	title: string;
	created_at: unknown;
	description?: string;
	category?: string | null;
	tags?: string[] | string | null;
	kind: "static" | "online";
	href: string;
};
export type ArchiveFilters = {
	tags: string[];
	categories: string[];
	uncategorized: boolean;
	year: string;
	source: "all" | "static" | "online";
	keyword: string;
};
export function normalizeArchiveTags(input: ArchiveEntry["tags"]): string[] {
	const tags = Array.isArray(input) ? input : typeof input === "string" ? input.split(",") : [];
	return [...new Set(tags.filter((t): t is string => typeof t === "string").map(t => t.trim()).filter(Boolean))];
}
export function parseArchiveFilters(query: string): ArchiveFilters {
	const params = new URLSearchParams(query);
	const values = (key: string) => [...new Set(params.getAll(key).map(s=>s.trim()).filter(Boolean))];
	const kind = params.get("source");
	return {
		tags: values("tag"), categories: values("category"), uncategorized: Boolean(params.get("uncategorized")),
		year: params.get("year") || "",
		source: kind === "static" || kind === "online" ? kind : "all",
		keyword: params.get("q") || "",
	};
}
export function serializeArchiveFilters(filters: ArchiveFilters): string {
	const params = new URLSearchParams();
	filters.tags.forEach(t=>params.append("tag", t));
	filters.categories.forEach(c=>params.append("category", c));
	if(filters.uncategorized) params.set("uncategorized","true");
	if(filters.year) params.set("year",filters.year);
	if(filters.source !== "all") params.set("source", filters.source);
	if(filters.keyword.trim()) params.set("q", filters.keyword.trim());
	const query=params.toString();
	return query ? "?" + query : "";
}
export function archiveYear(value: unknown): string {
	const date = articleDate(value);
	return date === "日期待核" ? "日期待核" : date.slice(0,4);
}
export function archiveFilterEntries(entries: ArchiveEntry[], filter: ArchiveFilters): ArchiveEntry[] {
	const keyword=filter.keyword.trim().toLocaleLowerCase();
	return entries.filter(entry=>{
		const tags=normalizeArchiveTags(entry.tags), cat=entry.category?.trim()||"";
		if(filter.tags.length && !tags.some(t=>filter.tags.includes(t))) return false;
		if(filter.categories.length && !filter.categories.includes(cat)) return false;
		if(filter.uncategorized && cat) return false;
		if(filter.year && archiveYear(entry.created_at)!==filter.year) return false;
		if(filter.source!=="all" && entry.kind!==filter.source) return false;
		return !keyword || [entry.title,entry.description,cat,...tags].join(" ").toLocaleLowerCase().includes(keyword);
	}).sort((a,b)=> articleSortTime(b.created_at)-articleSortTime(a.created_at) || a.title.localeCompare(b.title,"zh-CN") || (a.kind+":"+a.slug).localeCompare(b.kind+":"+b.slug));
}
export function groupArchiveYears(entries: ArchiveEntry[]): {year:string;entries:ArchiveEntry[]}[] {
	const groups = new Map<string, ArchiveEntry[]>();
	for(const entry of entries){
		const year=archiveYear(entry.created_at);
		const group=groups.get(year);
		if(group) group.push(entry);
		else groups.set(year,[entry]);
	}
	return [...groups].map(([year, entries])=>({year, entries}));
}
