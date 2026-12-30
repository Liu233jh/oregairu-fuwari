// Preview is a moving deployment alias: do not reuse a media response received
// before the matching release reached the edge. Production keeps immutable paths.
export const WALLPAPER_MEDIA_REV = "20261230-cpu-compat-2";
export function wallpaperMediaUrl(path:string,hostname=typeof location==="undefined"?"":location.hostname){
 return hostname==="preview.oregairu.top"&&path.startsWith("/hero-wallpapers/v1/")?path+"?rev="+WALLPAPER_MEDIA_REV:path;
}
