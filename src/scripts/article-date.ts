/** SQL D1 has historically returned Unix seconds, SQL datetime text and ISO.
 * Normalize for chronology and date display, without mutating article records. */
export function articleTime(value: unknown): number {
 if (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value.trim()))) {
  const n=Number(value);
  if(!Number.isFinite(n))return NaN;
  return Math.abs(n)<1e12?n*1000:n;
 }
 if(typeof value!=="string"||!value.trim())return NaN;
 const source=value.trim().replace(" ","T");
 // SQLite datetime is UTC. Date-only strings likewise use calendar date in UTC.
 const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(source)?source+"Z":source;
 return Date.parse(iso);
}
export function articleDate(value: unknown): string {
 const time=articleTime(value);
 try{return Number.isFinite(time)?new Date(time).toISOString().slice(0,10):"日期待核";}catch{return "日期待核";}
}
export function articleSortTime(value: unknown): number {
 const time=articleTime(value);return Number.isFinite(time)?time:Number.NEGATIVE_INFINITY;
}
