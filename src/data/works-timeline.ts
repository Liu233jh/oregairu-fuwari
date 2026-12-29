import art1 from "../assets/images/timeline/season-1.webp";
import art2 from "../assets/images/timeline/season-2.webp";
import art3 from "../assets/images/timeline/season-3.webp";

import ova1Art from "../assets/images/timeline/ova1.webp";
import ova2Art from "../assets/images/timeline/ova2.webp";
import ova3Art from "../assets/images/timeline/ova3.webp";

export const seasons = [
 {id:"s1",year:"2013",phase:"01 / BEGINNING",title:"我的青春恋爱物语果然有问题",subtitle:"第 1 季 · 相遇",date:"2013.04.04",episodes:13,art:art1.src,accent:"#599bd2",desc:"总武高中的奉仕部，由此打开了通往故事的第一扇门。",guide:"season-1",watch:"https://www.bilibili.com/bangumi/play/ss1539",source:"https://www.tbs.co.jp/anime/oregairu/1st/story/",
  ova:{id:"ova1",title:"第一季 OVA",art:ova1Art.src,artLabel:"TBS 官方剧照",date:"2013.09.19",watch:"https://www.bilibili.com/bangumi/play/ss3437",source:"https://www.tbs.co.jp/anime/oregairu/1st/news/news1308.html"}},
 {id:"s2",year:"2015",phase:"02 / THE TURNING POINT",title:"我的青春恋爱物语果然有问题。续",subtitle:"第 2 季 · 改变",date:"2015.04.02",episodes:13,art:art2.src,accent:"#d37699",desc:"当关系逐渐复杂，奉仕部的三人开始面对无法轻易回避的问题。",guide:"season-2",watch:"https://www.bilibili.com/bangumi/play/ss1540",source:"https://www.tbs.co.jp/anime/oregairu/2nd/onair/",
  ova:{id:"ova2",title:"第二季 OVA",art:ova2Art.src,artLabel:"MAGES 官方剧照",date:"2016.10.27",watch:"https://www.bilibili.com/bangumi/play/ss5622",source:"https://oregairu.mages.co.jp/2nd/product/"}},
 {id:"s3",year:"2020",phase:"03 / THE FINALE",title:"我的青春恋爱物语果然有问题。完",subtitle:"第 3 季 · 真物",date:"2020.07.09",episodes:12,art:art3.src,accent:"#c19948",desc:"在毕业季的前奏中，三个人各自迈向答案。",guide:"season-3",watch:"https://www.bilibili.com/bangumi/media/md28228386",source:"https://www.tbs.co.jp/anime/oregairu/onair/",
  ova:{id:"ova3",title:"第三季 OVA",art:ova3Art.src,artLabel:"MAGES 限定版发行图",date:"2023.04.27",watch:null,source:"https://oregairu.mages.co.jp/"}},
] as const;

export const volumes=["1","2","3","4","5","6","6.5","7","7.5","8","9","10","10.5","11","12","13","14","14.5"] as const;
export const milestones=[
 {year:"2011",date:"03 月",title:"第 1 卷",desc:"原著小说开始刊行。",source:"https://e-comi.shogakukan.co.jp/books/091990700000d0000000"},
 {year:"2015",date:"06 月",title:"第 11 卷",desc:"刊行进入故事后期。",source:"https://gagagabunko.jp/lineup/201506.html"},
 {year:"2018",date:"11 月",title:"第 13 卷",desc:"接近主线收束。",source:"https://gagagabunko.jp/lineup/201811.html"},
 {year:"2019",date:"11 月",title:"第 14 卷",desc:"原著主线完结。",source:"https://gagagabunko.jp/lineup/201911.html"},
 {year:"2021",date:"04 月",title:"第 14.5 卷",desc:"短篇集出版。",source:"https://gagagabunko.jp/lineup/202104.html"},
 {year:"2021",date:"09 月",title:"《结》1",desc:"平行故事路线，不计入原著 18 卷阅读进度。",source:"https://gagagabunko.jp/lineup/202109.html"},
 {year:"2026",date:"09 月",title:"15 周年",desc:"《结》3 刊行，系列迎来 15 周年。",source:"https://gagagabunko.jp/lineup/202609.html"},
] as const;

export const episodeKeys=seasons.flatMap(s=>[...Array.from({length:s.episodes},(_,i)=>s.id+"-"+(i+1)),s.ova.id]);
export const volumeKeys=volumes.map(v=>"v-"+v);
