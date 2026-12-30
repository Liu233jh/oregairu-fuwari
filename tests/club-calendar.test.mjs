import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {CLUB_DATES,CLUB_CALENDAR_ZONE,clubCalendar,millisecondsUntilClubMidnight} from '../src/scripts/club-calendar.ts';

test('annual calendar uses only verified sources and original release/official animation anniversary dates',()=>{
 assert.equal(CLUB_CALENDAR_ZONE,'Asia/Shanghai');
 assert.equal(CLUB_DATES.length,6);
 assert.deepEqual(CLUB_DATES.filter(e=>e.kind==='birthday').map(e=>[e.id,e.month,e.day]),[['yukino',1,3],['iroha',4,16],['yui',6,18],['hachiman',8,8]]);
 for(const event of CLUB_DATES)assert.match(event.source,/^https:\/\/(www\.tbs\.co\.jp\/anime\/oregairu\/|www\.shogakukan\.co\.jp\/books\/)/);
 assert.deepEqual(CLUB_DATES.filter(e=>e.kind==='anniversary').map(e=>[e.month,e.day,e.since]),[[3,18,2011],[4,5,2013]]);
 assert.match(CLUB_DATES[0].source,/news20210103_01\.html$/);
 const assetRoot=new URL('../public/',import.meta.url);
 if(existsSync(assetRoot))for(const event of CLUB_DATES.filter(e=>e.avatar))assert.ok(existsSync(new URL('.'+event.avatar,assetRoot)),event.avatar);
});

test('December 30 counts four calendar days to January 3 across the year boundary',()=>{
 const c=clubCalendar(new Date('2026-12-30T14:00:00Z'));
 assert.equal(c.iso,'2026-12-30'); assert.equal(c.today.length,0);
 assert.equal(c.nextBirthday.event.id,'yukino');assert.equal(c.nextBirthday.iso,'2027-01-03');
 assert.equal(c.nextBirthday.days,4);assert.equal(c.nextEvent.event.id,'yukino');
});
test('birthday switches at Beijing midnight, not UTC or another device timezone',()=>{
 const before=new Date('2027-01-02T15:59:59Z');
 assert.equal(millisecondsUntilClubMidnight(before),1000);
 assert.equal(clubCalendar(before).today.length,0);
 const at=new Date('2027-01-02T16:00:00Z');
 const c=clubCalendar(at);
 assert.equal(c.iso,'2027-01-03');
 assert.deepEqual(c.today.map(x=>x.event.id),['yukino']);
 assert.equal(c.nextBirthday.event.id,'iroha');assert.equal(c.nextEvent.event.id,'novel');
 assert.equal(millisecondsUntilClubMidnight(at),86400000);
 assert.equal(clubCalendar(new Date('2027-01-03T16:00:00Z')).today.length,0);
});
test('anniversary labels and leap-year days are correct',()=>{
 const novel=clubCalendar(new Date('2027-03-18T12:00:00+08:00'));
 assert.equal(novel.today[0].event.id,'novel');assert.equal(novel.today[0].anniversary,16);
 assert.equal(novel.nextEvent.event.id,'anime');assert.equal(novel.nextBirthday.event.id,'iroha');
 assert.equal(clubCalendar(new Date('2027-04-04T12:00:00+08:00')).today.length,0);
 const anime=clubCalendar(new Date('2027-04-05T12:00:00+08:00'));
 assert.equal(anime.today[0].event.id,'anime');assert.equal(anime.today[0].anniversary,14);
 const leap=clubCalendar(new Date('2028-02-28T12:00:00+08:00'));
 assert.equal(leap.nextEvent.event.id,'novel');assert.equal(leap.nextEvent.days,19);
 assert.equal(clubCalendar(new Date('2027-02-28T12:00:00+08:00')).nextEvent.days,18);
});
test('calendar exists below the cast, starts neutral until mounted and has no autoplay or server mutation',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const page=read('src/pages/club.astro'),component=read('src/components/ClubCalendar.svelte');
 assert.ok(page.indexOf('id="club-cast"')<page.indexOf('<ClubCalendar client:load'));
 assert.ok(page.indexOf('<ClubCalendar client:load')<page.indexOf('aria-labelledby="experience-title"'));
 assert.match(component,/calendar:ReturnType<typeof clubCalendar>\|null=null/);
 assert.match(component,/onMount\(/);assert.match(component,/millisecondsUntilClubMidnight\(now\)/);
 assert.match(component,/visibilitychange/);assert.match(component,/clearTimeout\(timer\)/);
 assert.match(component,/calendar\?\.today.length/);
 assert.match(component,/\/quotes\/\?char=\$\{character\}/);
 assert.match(component,/UTC\+08:00/);
 assert.match(component,/<details class="calendar-details">/);
 assert.doesNotMatch(component,/fetch\(|localStorage|<audio|\.play\(|animation:/);
});
