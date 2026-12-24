import type { KnowledgeItem } from "./types";

export const knowledge: KnowledgeItem[] = [
  {
    id: "yueyanglouji",
    subject: "语文",
    title: "《岳阳楼记》：由景入理",
    body: "文章借洞庭湖景象展开议论，以“先天下之忧而忧，后天下之乐而乐”表达超越个人得失的政治理想。阅读时注意写景、抒情与议论之间的层层推进。",
    location: { latitude: 29.383, longitude: 113.095, label: "湖南 · 岳阳楼 · 洞庭湖" },
    mapQuery: "岳阳楼记",
    context: "北宋 · 范仲淹｜古文阅读 · 结构与主旨",
    durationSeconds: 26,
    tags: ["古文", "范仲淹", "洞庭湖", "忧乐观"],
    examTags: ["写景抒情", "议论推进", "主旨概括"]
  },
  {
    id: "chibi-fu",
    subject: "语文",
    title: "《赤壁赋》：景、情、理的转换",
    body: "苏轼由赤壁夜游之景引出人生短暂与宇宙永恒的思考，再借客与苏子的问答转向旷达。黄州赤壁是文学地理关联，不等于三国赤壁之战的古战场。",
    location: { latitude: 30.45, longitude: 114.88, label: "湖北 · 黄州赤壁" },
    mapQuery: "赤壁赋",
    context: "北宋 · 苏轼｜赋体 · 主客问答 · 哲理",
    durationSeconds: 28,
    tags: ["古文", "苏轼", "黄州", "人生哲思"],
    examTags: ["情感变化", "主客问答", "景情理关系"]
  },
  {
    id: "qin-yuanchun-changsha",
    subject: "语文",
    title: "《沁园春·长沙》：意象与主体情怀",
    body: "作品以湘江秋景为背景，通过远近、高低、动静结合的意象组织画面，并由自然景物转入对青年时代和社会责任的追问。",
    location: { latitude: 28.18, longitude: 112.96, label: "湖南 · 长沙 · 橘子洲" },
    mapQuery: "沁园春长沙",
    context: "现代诗词｜意象组合 · 情景关系",
    durationSeconds: 25,
    tags: ["现代诗词", "长沙", "意象", "情景交融"],
    examTags: ["意象分析", "表现手法", "情感主旨"]
  },
  {
    id: "poetry-reading-method",
    subject: "语文",
    title: "古典诗歌：羁旅思乡诗的常见表达",
    body: "上海高中诗歌阅读可按题材辨析：即事（景）抒怀、羁旅远行、送别留别、咏物言志、山水田园、边塞征战、怀古咏史。分类只是进入文本的入口，最终仍须结合具体意象、语境和表达方式判断情感。",
    context: "诗歌鉴赏｜题材辨析 · 意象与情感",
    durationSeconds: 25,
    tags: ["古典诗歌", "羁旅", "思乡", "意象"],
    examTags: ["诗歌题材", "意象作用", "情感分析"],
    sourceNotes: ["浦东新区教育发展研究院：诗歌阅读题材梳理与赏析角度（教研资料）https://jfy.pudong-edu.sh.cn/web/pdjfy/4560004-4560000016659.htm?Page=1055"]
  },
  {
    id: "peru-current",
    subject: "地理",
    title: "秘鲁寒流与上升流渔场",
    body: "秘鲁沿岸冷水流系与离岸风等因素共同促进沿岸上升流，深层富含营养盐的海水上涌，支持浮游生物繁盛，形成重要渔场。",
    location: { latitude: -20, longitude: -77.5, label: "南美洲西岸 · 秘鲁寒流" },
    mapQuery: "秘鲁寒流",
    context: "海水运动｜洋流 · 上升流 · 渔场",
    durationSeconds: 25,
    tags: ["秘鲁寒流", "洪堡寒流", "上升流", "渔场"],
    examTags: ["洋流分布", "渔场成因", "海气相互作用"]
  },
  {
    id: "east-african-rift",
    subject: "地理",
    title: "东非大裂谷：板块张裂的地表响应",
    body: "东非裂谷带与岩石圈伸展、断裂活动有关，地堑、火山和湖泊等地貌沿裂谷带分布，是理解板块构造与内力作用的典型区域。",
    location: { latitude: -1, longitude: 35.5, label: "东非 · 大裂谷" },
    mapQuery: "东非大裂谷",
    context: "构造地貌｜板块运动 · 内力作用",
    durationSeconds: 24,
    tags: ["板块构造", "张裂", "裂谷", "火山"],
    examTags: ["内力作用", "地貌成因", "板块边界"]
  },
  {
    id: "an-shi-rebellion",
    subject: "历史",
    title: "安史之乱：唐朝由盛转衰的重要转折",
    body: "安史之乱于755年由范阳一带起兵，战事波及河北、洛阳、长安等地，至763年结束。地图同时标出起兵相关地与重要战事节点，不能把整个事件简化为单一发生点。",
    location: { latitude: 116.4, longitude: 39.9, label: "唐代范阳镇 · 今北京一带" },
    mapQuery: "安史之乱",
    context: "唐代中后期｜藩镇势力 · 中央与地方关系",
    durationSeconds: 28,
    tags: ["唐朝", "安史之乱", "范阳", "藩镇"],
    examTags: ["唐朝衰落", "藩镇割据", "历史阶段特征"]
  },
  {
    id: "red-cliff-battle",
    subject: "历史",
    title: "赤壁之战：三国鼎立局面的关键战役",
    body: "赤壁之战发生于东汉末年，孙刘联军在长江中游地区抵抗曹军，战役影响了此后魏、蜀、吴三方格局的形成。古战场具体位置仍有考证讨论。",
    location: { latitude: 29.88, longitude: 113.65, label: "湖北 · 赤壁一带" },
    mapQuery: "赤壁之战",
    context: "东汉末年｜区域形势 · 政权格局",
    durationSeconds: 26,
    tags: ["东汉末年", "孙刘联军", "曹操", "三国"],
    examTags: ["历史地图", "战争影响", "政权演变"]
  },
  {
    id: "silk-road",
    subject: "历史",
    title: "陆上丝绸之路：跨区域交流网络",
    body: "陆上丝绸之路并非一条固定道路，而是由绿洲、山口、商贸城市和多条支线构成的交通网络，推动了商品、技术、宗教与文化交流。",
    location: { latitude: 40.1, longitude: 75.9, label: "中亚 · 天山以西" },
    context: "古代中国与世界｜交通 · 交流 · 贸易",
    durationSeconds: 25,
    tags: ["丝绸之路", "中外交流", "绿洲", "商贸"],
    examTags: ["古代交通", "文明交流", "路线识图"]
  },
  {
    id: "huangshan",
    subject: "地理",
    title: "黄山：花岗岩地貌与外力作用",
    body: "花岗岩节理发育，在风化、流水侵蚀和重力崩塌等作用下形成峰林、怪石与陡峭峰壁。观察地貌时要区分岩性基础与外力塑造。",
    location: { latitude: 30.13, longitude: 118.17, label: "安徽 · 黄山" },
    context: "地貌观察｜岩性 · 风化 · 重力作用",
    durationSeconds: 23,
    tags: ["花岗岩", "风化", "地貌", "黄山"],
    examTags: ["地貌成因", "外力作用", "岩石类型"]
  },
  {
    id: "latitude-distance",
    subject: "数学",
    title: "纬度与地球表面距离",
    body: "沿同一经线，纬度相差1°的弧长约为111千米；经线在两极汇聚，因此同一纬度上经度差对应的实际距离会随纬度升高而缩短。",
    context: "球面几何｜角度 · 弧长 · 地理坐标",
    durationSeconds: 22,
    tags: ["球面几何", "纬度", "弧长"],
    examTags: ["弧长计算", "球面位置关系"]
  }
];
