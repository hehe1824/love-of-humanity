import type { KnowledgeItem } from "./types";

export const knowledge: KnowledgeItem[] = [
  { id:"yueyanglouji", subject:"语文", title:"《岳阳楼记》", body:"先天下之忧而忧，后天下之乐而乐。", location:{latitude:29.38,longitude:113.12,label:"湖南 · 洞庭湖"}, context:"北宋 · 范仲淹。洞庭湖的水域与迁客骚人的登临经验，构成了文章的空间背景。", durationSeconds:24, tags:["古文","北宋","洞庭湖"] },
  { id:"huangshan", subject:"地理", title:"黄山：花岗岩峰林", body:"节理发育的花岗岩，在风化与重力崩塌作用下形成奇峰、怪石与陡峭峰壁。", location:{latitude:30.13,longitude:118.17,label:"安徽 · 黄山"}, context:"地貌观察 · 花岗岩地貌", durationSeconds:22, tags:["花岗岩","风化","地貌"] },
  { id:"peru-current", subject:"地理", title:"秘鲁渔场", body:"秘鲁寒流带来冷水，上升流将深层营养盐带到表层，支持浮游生物繁盛，形成重要渔场。", location:{latitude:-12.0,longitude:-77.0,label:"南美洲西岸"}, context:"洋流 · 上升流 · 渔场", durationSeconds:24, tags:["秘鲁寒流","上升流","生态"] },
  { id:"silk-road", subject:"历史", title:"陆上丝绸之路", body:"绿洲、山口与商贸城市共同构成跨区域交流网络，商品、技术与观念沿途传播。", location:{latitude:40.1,longitude:75.9,label:"中亚 · 天山以西"}, context:"古代欧亚交流 · 路线示意", durationSeconds:24, tags:["交流","贸易","古代史"] },
  { id:"plate-tectonics", subject:"地理", title:"板块边界与地震", body:"板块相互作用使岩石圈积累应力，断层突然错动时，能量以地震波形式释放。", location:{latitude:35.7,longitude:139.7,label:"日本 · 环太平洋地带"}, context:"地球动力 · 板块构造", durationSeconds:22, tags:["板块","地震","地球动力"] },
  { id:"latitude", subject:"数学", title:"纬度与地球上的距离", body:"沿同一经线，纬度相差 1° 的弧长约为 111 千米；经线则在两极汇聚。", location:{latitude:0,longitude:0,label:"几内亚湾附近"}, context:"球面几何 · 地理坐标", durationSeconds:20, tags:["球面","角度","坐标"] },
  { id:"coral", subject:"生物", title:"珊瑚礁生态系统", body:"珊瑚虫与共生藻类相互依存，温度变化、酸化和污染都会影响珊瑚礁的稳定。", location:{latitude:-18.3,longitude:147.7,label:"澳大利亚 · 大堡礁"}, context:"共生关系 · 海洋生态", durationSeconds:22, tags:["共生","生态系统","海洋"] },
  { id:"industrial-revolution", subject:"历史", title:"工业革命与城市", body:"机器生产改变了劳动组织和能源利用，也推动人口向工业城市集中。", location:{latitude:53.48,longitude:-2.24,label:"英国 · 曼彻斯特"}, context:"近代史 · 工业化", durationSeconds:22, tags:["工业革命","城市化","能源"] }
];