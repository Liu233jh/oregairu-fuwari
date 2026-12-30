/** The fan archive observes annual dates in Beijing (UTC+08:00), not UTC or
 * an arbitrary visitor/device timezone. Every date has a publisher/broadcaster source. */
export const CLUB_CALENDAR_ZONE = "Asia/Shanghai";
export type ClubDate = {
 id:string; day:number; month:number; title:string;
 kind:"birthday"|"anniversary";
 source:string; sourceLabel:string; description:string;
 character?:string; avatar?:string; since?:number;
};
export const CLUB_DATES: readonly ClubDate[] = [
 {
  id:"yukino",month:1,day:3,title:"雪之下雪乃生日",kind:"birthday",
  character:"yukino",avatar:"/avatars/yukino.webp",
  source:"https://www.tbs.co.jp/anime/oregairu/news/news20210103_01.html",sourceLabel:"TBS · 雪乃生日公告",
  description:"今天为雪乃留一杯热茶。"
 },
 {
  id:"novel",month:3,day:18,title:"原作小说第1卷发行纪念日",kind:"anniversary",since:2011,
  source:"https://www.shogakukan.co.jp/books/09451262",sourceLabel:"小学馆 · 原作第1卷",
  description:"2011 年 3 月 18 日，原作第一卷发行。"
 },
 {
  id:"anime",month:4,day:5,title:"动画开播纪念日",kind:"anniversary",since:2013,
  source:"https://www.tbs.co.jp/anime/oregairu/10th/allnight/",sourceLabel:"TBS · 动画十周年公告",
  // The 2013 television listing used 4/4 late-night; the anniversary project
  // explicitly uses April 5, the following civil day. Retain this distinction.
  description:"TBS 十周年项目明确以 4 月 5 日为动画放送纪念日。"
 },
 {
  id:"iroha",month:4,day:16,title:"一色彩羽生日",kind:"birthday",
  character:"iroha",avatar:"/avatars/iroha.webp",
  source:"https://www.tbs.co.jp/anime/oregairu/news/news20200416_01.html",sourceLabel:"TBS · 彩羽生日公告",
  description:"今天为彩羽留一份小小的祝福。"
 },
 {
  id:"yui",month:6,day:18,title:"由比滨结衣生日",kind:"birthday",
  character:"yui",avatar:"/avatars/yui.webp",
  source:"https://www.tbs.co.jp/anime/oregairu/news/news20200618_01.html",sourceLabel:"TBS · 结衣生日公告",
  description:"今天为结衣留一份甜点与祝福。"
 },
 {
  id:"hachiman",month:8,day:8,title:"比企谷八幡生日",kind:"birthday",
  character:"hachiman",avatar:"/avatars/hachiman.webp",
  source:"https://www.tbs.co.jp/anime/oregairu/2nd/news/news1608.html",sourceLabel:"TBS · 八幡生日公告",
  description:"今天为八幡留下一份生日祝福。"
 },
] as const;
type CivilDate = {year:number;month:number;day:number};
const DAY=86400000;
const clock = new Intl.DateTimeFormat("en-CA",{timeZone:CLUB_CALENDAR_ZONE,year:"numeric",month:"numeric",day:"numeric"});
export function clubCivilDate(now:Date):CivilDate {
 const parts=Object.fromEntries(clock.formatToParts(now).map(p=>[p.type,p.value]));
 return {year:Number(parts.year),month:Number(parts.month),day:Number(parts.day)};
}
export function clubDateISO(date:CivilDate){
 const z=(v:number)=>String(v).padStart(2,"0");
 return `${date.year}-${z(date.month)}-${z(date.day)}`;
}
const serial=({year,month,day}:CivilDate)=>Math.round(Date.UTC(year,month-1,day)/DAY);
export type ClubOccurrence = {event:ClubDate;date:CivilDate;iso:string;days:number;anniversary?:number};
export function clubCalendar(now:Date){
 const date=clubCivilDate(now),todaySerial=serial(date);
 const today:ClubOccurrence[]=[];
 const upcoming:ClubOccurrence[]=[];
 for(const event of CLUB_DATES){
  let year=Math.max(date.year,event.since??date.year);
  let next={year,month:event.month,day:event.day};
  let days=serial(next)-todaySerial;
  if(days===0){
   today.push({event,date:next,iso:clubDateISO(next),days:0,anniversary:event.since===undefined?undefined:year-event.since});
  }
  // Upcoming means strictly in the future, even on this character's birthday.
  if(days<=0){year++;next={year,month:event.month,day:event.day};days=serial(next)-todaySerial;}
  upcoming.push({event,date:next,iso:clubDateISO(next),days,anniversary:event.since===undefined?undefined:year-event.since});
 }
 upcoming.sort((a,b)=>a.days-b.days);
 return {date,iso:clubDateISO(date),today,upcoming,nextEvent:upcoming[0],nextBirthday:upcoming.find(e=>e.event.kind==="birthday")!};
}
export function millisecondsUntilClubMidnight(now:Date){
 const {year,month,day}=clubCivilDate(now);
 // Asia/Shanghai observes UTC+8 year-round in the current calendar.
 return Math.max(1, Date.UTC(year,month-1,day+1)-8*3600000-now.getTime());
}
