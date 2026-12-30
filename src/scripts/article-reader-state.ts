/** Article-only progress: 0 at the first readable line, 100 at the last.
 *   Comments and the footer are intentionally excluded. */
export function articleProgress(
	bodyTop: number,
	bodyBottom: number,
	readingTop: number,
	readingBottom: number,
): number {
	const height = Math.max(0, bodyBottom - bodyTop);
	const visibleHeight = Math.max(1, readingBottom - readingTop);
	if (!height || bodyTop >= readingBottom) return 0;
	if (bodyBottom <= readingBottom) return 100;
	if (bodyTop >= readingTop || height <= visibleHeight) return 0;
	return Math.min(99, Math.max(0, Math.round(
		100 * (readingTop - bodyTop) / (height - visibleHeight),
	)));
}

/** Index of the most recent heading reached, not a guessed percent of headings. */
export function activeArticleHeading(tops: number[], offset: number): number {
	let active = -1;
	for (let i = 0; i < tops.length; i++) {
		if (tops[i] > offset) break;
		active = i;
	}
	return active;
}

/** The small plain-text editor's paragraphs remain plain text. A heading is
 *   separated from any following prose (even when there is no blank line). */
export function parseOnlineArticle(content: string): {kind:"heading"|"paragraph";text:string;id?:string;depth?:number}[] {
	const blocks = [];
	for (const [index, block] of String(content || "").replace(/\r\n/g, "\n").split(/\n\s*\n/).entries()) {
		const line = block.match(/^(#{1,4})[ \t]+([^\n]+)(?:\n([\s\S]*))?$/);
		if (line) {
			blocks.push({kind:"heading" as const,text:line[2],id:`online-section-${index + 1}`,depth:Math.max(2, line[1].length)});
			if(line[3]?.trim()) blocks.push({kind:"paragraph" as const,text:line[3]});
		} else if (block.trim()) blocks.push({kind:"paragraph" as const,text:block});
	}
	return blocks;
}
