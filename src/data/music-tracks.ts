// Four website playback copies supplied and approved for public use by the site owner.
// Private imports, if any, stay in the visitor's browser via IndexedDB.
export interface MusicTrack {
 id:string; title:string; artist:string;
 kind:"instrumental"|"op"|"ed"|"other";
 src:string; cover?:string;
}
export const musicTracks: readonly MusicTrack[] = [
 {id:"three-together",title:"3人でいる時間",artist:"帆足圭吾",kind:"instrumental",src:"/music/three-together.mp3"},
 {id:"yui-decision",title:"結衣の決意",artist:"帆足圭吾",kind:"instrumental",src:"/music/yui-decision.mp3"},
 {id:"yukitoki",title:"ユキトキ（雪融）",artist:"やなぎなぎ",kind:"op",src:"/music/yukitoki.mp3"},
 {id:"harumodoki",title:"春擬き",artist:"やなぎなぎ",kind:"op",src:"/music/harumodoki.mp3"},
];
