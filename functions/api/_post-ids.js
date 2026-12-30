// Exact published static article slugs. The regression test checks these against content sources.
export const ALL_POST_IDS=Object.freeze(["about-yahari","car-accident-hidden-line","character-guide","core-concepts","faq","how-quotes-were-built","intro-and-watch-order","oregairu-studies","reviews-and-legacy","season-1","season-2","season-3","yui-analysis","yukino-analysis"]);
const knownPosts=new Set(ALL_POST_IDS);
export const validPostSlug=slug=>typeof slug==='string'&&knownPosts.has(slug);
