/** All hue values must be usable CSS angles; corrupt or stale preferences
 * must not make the entire site's palette invalid. Zero is a valid hue. */
export function normalizeHue(value: unknown, fallback = 247): number {
 if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return fallback;
 const n = Number(value);
 return Number.isFinite(n) && n >= 0 && n <= 360 ? Math.round(n) : fallback;
}
