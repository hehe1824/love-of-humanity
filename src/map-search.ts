export type Position = [longitude: number, latitude: number];

export type MapGeometry =
  | { type: "Point"; coordinates: Position }
  | { type: "MultiPoint"; coordinates: Position[] }
  | { type: "LineString"; coordinates: Position[] }
  | { type: "MultiLineString"; coordinates: Position[][] }
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };

export interface MapFeature {
  id: string;
  name: string;
  aliases: string[];
  geometry: MapGeometry;
  /** A stable camera target, not a claim that the whole feature is a point. */
  focus: Position;
  description: string;
}

export type MapSearchQuery = string;

export interface MapSearchResult {
  query: string;
  label: string;
  focus: Position;
  features: MapFeature[];
}

/**
 * Small offline gazetteer for curriculum knowledge. Geometry is deliberately
 * separate from the camera focus so lines/areas are not reduced to point data.
 */
const features: MapFeature[] = [
  {
    id: "peru-current",
    name: "秘鲁寒流（洪堡寒流）",
    aliases: ["秘鲁寒流", "洪堡寒流", "秘鲁渔场", "Peru Current", "Humboldt Current"],
    geometry: {
      type: "LineString",
      coordinates: [
        [-76.2, -43.0], [-76.8, -38.0], [-77.4, -32.0],
        [-78.0, -26.0], [-78.0, -20.0], [-77.6, -15.0],
        [-77.0, -10.0], [-80.0, -5.0]
      ]
    },
    focus: [-77.5, -20.0],
    description: "南美洲西岸外海的冷水流系示意；线条为教学示意，不代表精密海洋观测轨迹。"
  },
  {
    id: "east-african-rift",
    name: "东非大裂谷",
    aliases: ["东非大裂谷", "东非裂谷", "East African Rift"],
    geometry: {
      type: "LineString",
      coordinates: [
        [36.0, 12.0], [38.0, 6.0], [36.0, 0.0],
        [35.0, -6.0], [34.0, -12.0], [30.0, -18.0]
      ]
    },
    focus: [35.5, -1.0],
    description: "东非裂谷带概略走向示意，实际由多个裂谷段和支系构成。"
  },
  {
    id: "an-lushan-fanyang",
    name: "范阳（安史之乱起兵相关地）",
    aliases: ["范阳", "安禄山起兵地", "安史之乱起点"],
    geometry: { type: "Point", coordinates: [116.4, 39.9] },
    focus: [116.4, 39.9],
    description: "唐代范阳镇治所大致位于今北京一带；古今行政区划不可直接等同。"
  },
  {
    id: "an-lushan-luoyang",
    name: "洛阳（安史之乱重要战事区域）",
    aliases: ["洛阳", "安史之乱洛阳", "安禄山称帝"],
    geometry: { type: "Point", coordinates: [112.45, 34.62] },
    focus: [112.45, 34.62],
    description: "安史之乱期间的重要政治与军事中心。"
  },
  {
    id: "an-lushan-changan",
    name: "长安（安史之乱重要战事区域）",
    aliases: ["长安", "安史之乱长安", "唐朝长安"],
    geometry: { type: "Point", coordinates: [108.94, 34.34] },
    focus: [108.94, 34.34],
    description: "唐朝都城，安史之乱期间失守并成为重要历史节点。"
  },
  {
    id: "red-cliff",
    name: "赤壁之战相关古战场区域",
    aliases: ["赤壁之战", "赤壁古战场", "赤壁"],
    geometry: {
      type: "Polygon",
      coordinates: [[
        [113.55, 29.75], [113.75, 29.75], [113.82, 29.92],
        [113.62, 30.02], [113.48, 29.91], [113.55, 29.75]
      ]]
    },
    focus: [113.65, 29.88],
    description: "今湖北赤壁一带的教学定位范围；古战场具体位置存在历史地理考证差异。"
  },
  {
    id: "yueyang-tower",
    name: "岳阳楼",
    aliases: ["岳阳楼", "岳阳楼记", "洞庭湖"],
    geometry: { type: "Point", coordinates: [113.095, 29.383] },
    focus: [113.095, 29.383],
    description: "《岳阳楼记》的重要地理背景；作品作于庆历年间，须区分写作地点与描写对象。"
  },
  {
    id: "huangzhou-red-cliff",
    name: "黄州赤壁（文学地理关联）",
    aliases: ["赤壁赋", "前赤壁赋", "后赤壁赋", "黄州赤壁", "苏轼黄州"],
    geometry: { type: "Point", coordinates: [114.88, 30.45] },
    focus: [114.88, 30.45],
    description: "苏轼黄州时期作品所关联的黄州赤壁；不可与三国赤壁之战古战场混为一谈。"
  },
  {
    id: "yellow-crane-tower",
    name: "武汉黄鹤楼",
    aliases: ["崔颢黄鹤楼", "黄鹤楼诗", "黄鹤楼"],
    geometry: { type: "Point", coordinates: [114.305, 30.544] },
    focus: [114.305, 30.544],
    description: "崔颢《黄鹤楼》所描写的武汉黄鹤楼所在地；现存建筑为后世重建。"
  },
  {
    id: "lushan-waterfall",
    name: "庐山香炉峰瀑布景区",
    aliases: ["望庐山瀑布", "庐山瀑布", "香炉峰瀑布"],
    geometry: { type: "Point", coordinates: [115.97, 29.56] },
    focus: [115.97, 29.56],
    description: "李白《望庐山瀑布》的山岳景观关联区域；以景区级位置表达，不指定唯一瀑布点。"
  },
  {
    id: "fengqiao-hanshan",
    name: "苏州枫桥—寒山寺",
    aliases: ["枫桥夜泊", "寒山寺", "枫桥"],
    geometry: { type: "Point", coordinates: [120.57, 31.31] },
    focus: [120.57, 31.31],
    description: "《枫桥夜泊》的传统地理关联地；传统认定不等于已证实的唯一历史现场。"
  },
  {
    id: "baidi-city",
    name: "奉节白帝城",
    aliases: ["早发白帝城", "白帝城", "夔州"],
    geometry: { type: "Point", coordinates: [109.57, 31.05] },
    focus: [109.57, 31.05],
    description: "李白《早发白帝城》的出发地理关联点，位于今重庆奉节。"
  },
  {
    id: "fengjie-kuizhou",
    name: "奉节古夔州区域",
    aliases: ["杜甫登高夔州", "杜甫登高", "夔州登高"],
    geometry: { type: "Point", coordinates: [109.47, 31.02] },
    focus: [109.47, 31.02],
    description: "杜甫夔州时期诗歌的区域级文学地理关联，非单一登临建筑坐标。"
  },
  {
    id: "cambridge-river-cam",
    name: "剑桥康河与国王学院桥",
    aliases: ["再别康桥", "康桥", "康河", "King's College Bridge"],
    geometry: { type: "Point", coordinates: [0.116, 52.205] },
    focus: [0.116, 52.205],
    description: "徐志摩《再别康桥》关联的剑桥康河景观区域。"
  },
  {
    id: "tsinghua-lotus-pond",
    name: "清华园荷塘区域",
    aliases: ["荷塘月色", "清华园荷塘", "朱自清荷塘"],
    geometry: { type: "Point", coordinates: [116.326, 39.999] },
    focus: [116.326, 39.999],
    description: "朱自清《荷塘月色》的校园景观关联地；校园景观随时间变化。"
  },
  {
    id: "beijing-old-capital",
    name: "北京旧城（故都秋景）",
    aliases: ["故都的秋", "北平的秋", "郁达夫故都"],
    geometry: { type: "Point", coordinates: [116.407, 39.904] },
    focus: [116.407, 39.904],
    description: "《故都的秋》描写的城市级空间，不对应单一可考证的故址。"
  },
  {
    id: "xilin-temple",
    name: "庐山西林寺",
    aliases: ["题西林壁", "西林寺", "苏轼题西林壁"],
    geometry: { type: "Point", coordinates: [115.96, 29.57] },
    focus: [115.96, 29.57],
    description: "苏轼《题西林壁》的题写地点关联，位于庐山西林寺一带。"
  },
  {
    id: "west-lake-hangzhou",
    name: "杭州西湖",
    aliases: ["饮湖上初晴后雨", "西湖", "苏轼西湖"],
    geometry: { type: "Point", coordinates: [120.15, 30.24] },
    focus: [120.15, 30.24],
    description: "苏轼《饮湖上初晴后雨》描写的西湖景观。"
  },
  {
    id: "tianmen-mountain-yangtze",
    name: "长江天门山段",
    aliases: ["望天门山", "天门山李白", "李白天门山"],
    geometry: { type: "Point", coordinates: [118.36, 31.58] },
    focus: [118.36, 31.58],
    description: "李白《望天门山》描写的长江与天门山景观区域。"
  },
  {
    id: "shu-road-route",
    name: "秦岭—蜀道通道（概略）",
    aliases: ["蜀道难", "蜀道", "秦蜀古道"],
    geometry: {
      type: "LineString",
      coordinates: [[108.94,34.34],[107.7,33.9],[106.8,33.3],[106.1,32.7],[105.5,32.0],[104.1,30.7]]
    },
    focus: [106.2, 32.7],
    description: "秦岭至四川盆地的古道通道概略示意，非单一路线或精确历史道路复原。"
  },
  {
    id: "orange-isle",
    name: "长沙橘子洲",
    aliases: ["沁园春长沙", "橘子洲", "长沙"],
    geometry: { type: "Point", coordinates: [112.96, 28.18] },
    focus: [112.96, 28.18],
    description: "《沁园春·长沙》的重要地理背景。"
  },
  {
    id: "oku-no-hosomichi-route",
    name: "《奥之细道》行旅路线（概略）",
    aliases: ["Oku no Hosomichi Hiraizumi", "Oku no Hosomichi route", "奥之细道行旅路线", "奥之细道路线", "松尾芭蕉行旅"],
    geometry: {
      type: "LineString",
      coordinates: [
        [139.69, 35.68], [140.87, 38.26], [141.113, 38.987],
        [140.10, 39.72], [139.88, 37.49], [138.18, 36.65],
        [136.66, 36.57], [136.90, 35.50], [136.62, 35.36]
      ]
    },
    focus: [141.113, 38.987],
    description: "《奥之细道》主要行旅节点的概略连线，便于观察文学行旅的空间跨度；不是精确道路轨迹，也不表示各段均按直线行进。"
  },{
    id: "himalaya-range", name: "喜马拉雅山脉", aliases: ["喜马拉雅山脉", "喜马拉雅", "Himalayas"],
    geometry: { type: "LineString", coordinates: [[73.0,35.0],[78.0,34.5],[83.0,31.5],[88.0,28.5],[93.0,27.5],[97.0,28.0]] },
    focus: [86.0, 29.5], description: "喜马拉雅山系概略走向示意，不代表单一地质边界或精确山脊线。"
  },
  {
    id: "tibetan-plateau", name: "青藏高原", aliases: ["青藏高原", "Tibetan Plateau"],
    geometry: { type: "Polygon", coordinates: [[[73.0,35.0],[78.0,40.0],[90.0,40.5],[100.0,35.0],[98.0,28.0],[90.0,27.0],[82.0,28.0],[75.0,31.0],[73.0,35.0]]] },
    focus: [88.0, 33.0], description: "青藏高原教学示意范围，边界为概略表达，不是统一的行政或地质界线。"
  },
  {
    id: "amazon-basin", name: "亚马孙流域", aliases: ["亚马孙流域", "亚马逊流域", "Amazon Basin"],
    geometry: { type: "Polygon", coordinates: [[[-79.0,0.0],[-73.0,5.0],[-63.0,5.0],[-50.0,2.0],[-48.0,-5.0],[-55.0,-12.0],[-68.0,-10.0],[-75.0,-5.0],[-79.0,0.0]]] },
    focus: [-62.0,-3.0], description: "亚马孙流域概略范围示意；实际分水岭边界复杂，非测绘边界。"
  },
  {
    id: "sahara-desert", name: "撒哈拉沙漠", aliases: ["撒哈拉沙漠", "撒哈拉", "Sahara Desert"],
    geometry: { type: "Polygon", coordinates: [[[-17.0,20.0],[-15.0,30.0],[5.0,34.0],[25.0,32.0],[35.0,22.0],[30.0,15.0],[10.0,15.0],[-5.0,16.0],[-17.0,20.0]]] },
    focus: [13.0,23.0], description: "撒哈拉沙漠教学概略范围，沙漠边缘随降水与植被条件变化。"
  },
  {
    id: "atacama-desert", name: "阿塔卡马沙漠", aliases: ["阿塔卡马沙漠", "阿塔卡马", "Atacama Desert"],
    geometry: { type: "Polygon", coordinates: [[[-71.5,-17.0],[-69.0,-18.0],[-68.0,-24.0],[-69.0,-29.0],[-71.0,-27.0],[-71.5,-17.0]]] },
    focus: [-69.2,-24.5], description: "阿塔卡马沙漠核心干旱带概略范围，不代表统一的气候分区边界。"
  },
  {
    id: "gulf-stream", name: "墨西哥湾暖流系统", aliases: ["墨西哥湾暖流", "湾流", "Gulf Stream"],
    geometry: { type: "LineString", coordinates: [[-83.0,25.0],[-80.0,30.0],[-78.0,35.0],[-74.0,39.0],[-68.0,42.0],[-60.0,45.0],[-50.0,48.0]] },
    focus: [-65.0,35.0], description: "湾流系统的概略路径示意；海流轴线和强度会随时间变化。"
  },
  {
    id: "kuroshio-current", name: "黑潮", aliases: ["黑潮", "日本暖流", "Kuroshio"],
    geometry: { type: "LineString", coordinates: [[121.0,22.0],[124.0,25.0],[127.0,27.0],[130.0,30.0],[134.0,32.0],[138.0,34.0],[142.0,36.0]] },
    focus: [130.0,29.0], description: "黑潮主轴概略路径示意，具体流路会发生季节及年际变化。"
  },
  {
    id: "yangtze-river", name: "长江干流", aliases: ["长江", "长江干流", "Yangtze River"],
    geometry: { type: "LineString", coordinates: [[91.0,33.0],[97.0,32.5],[102.0,30.5],[106.0,29.5],[110.0,30.0],[114.0,30.5],[118.0,31.5],[121.8,31.4]] },
    focus: [112.5,30.5], description: "长江干流概略连线，仅用于展示总体流向，不替代河道矢量数据。"
  },
  {
    id: "loess-plateau", name: "黄土高原", aliases: ["黄土高原", "Loess Plateau"],
    geometry: { type: "Polygon", coordinates: [[[103.0,34.0],[105.0,38.5],[109.0,41.0],[114.0,39.0],[113.0,35.0],[109.0,32.0],[105.0,32.0],[103.0,34.0]]] },
    focus: [109.0,36.0], description: "黄土高原教学概略范围，实际黄土分布与地貌区边界并不完全重合。"
  },
  {
    id: "great-barrier-reef", name: "大堡礁", aliases: ["大堡礁", "Great Barrier Reef"],
    geometry: { type: "LineString", coordinates: [[145.5,-10.5],[146.0,-14.0],[147.0,-18.0],[148.0,-21.0],[150.0,-24.0]] },
    focus: [147.0,-18.5], description: "大堡礁主体分布带概略示意；其由众多珊瑚礁体构成，并非连续单一礁体。"
  },
  {
    id: "south-asian-monsoon", name: "南亚季风区", aliases: ["南亚季风区", "印度季风区", "南亚季风", "Indian Monsoon"],
    geometry: { type: "Polygon", coordinates: [[[60.0,5.0],[68.0,28.0],[80.0,31.0],[94.0,28.0],[100.0,20.0],[91.0,5.0],[75.0,2.0],[60.0,5.0]]] },
    focus: [80.0,20.0], description: "南亚季风影响区教学示意范围，季风降水和风场边界随季节变化。"
  },
  {
    id: "history-qin-xianyang", name: "秦都咸阳", aliases: ["秦统一六国 咸阳", "秦都咸阳", "秦朝咸阳"],
    geometry: { type: "Point", coordinates: [108.71, 34.33] }, focus: [108.71, 34.33],
    description: "秦都咸阳遗址相关区域定位；古代都城范围与现代城市中心并不完全重合。"
  },
  {
    id: "history-silk-road", name: "陆上丝绸之路主要节点（概略）", aliases: ["丝绸之路", "陆上丝绸之路", "Silk Road"],
    geometry: { type: "LineString", coordinates: [[108.94,34.34],[103.82,36.06],[98.49,39.73],[94.66,40.14],[75.99,39.47]] },
    focus: [94.66, 40.14], description: "汉唐时期陆上丝绸之路部分节点的教学示意连线；历史上存在多条支线和不同时期的路线变化。"
  },
  {
    id: "history-grand-canal", name: "中国大运河历史线路（概略）", aliases: ["中国大运河", "大运河历史线路", "Grand Canal China"],
    geometry: { type: "LineString", coordinates: [[116.40,39.90],[117.20,39.13],[116.30,37.45],[115.70,36.85],[116.99,35.41],[119.41,32.39],[120.20,30.25]] },
    focus: [119.41,32.39], description: "大运河若干历史河段和城市节点的教学概略连线；历代河道多次改线，非某一朝代的精确全线复原。"
  },
  {
    id: "history-quanzhou-port", name: "宋元泉州港", aliases: ["宋元泉州海上贸易", "泉州港", "Quanzhou maritime trade"],
    geometry: { type: "Point", coordinates: [118.59,24.92] }, focus: [118.59,24.92],
    description: "宋元泉州港及相关遗产区的城市级定位。"
  },
  {
    id: "history-zheng-he-route", name: "郑和下西洋主要航行区域（概略）", aliases: ["郑和下西洋航线", "郑和航线", "Zheng He voyages"],
    geometry: { type: "LineString", coordinates: [[121.55,31.62],[103.82,1.29],[79.85,6.93],[75.78,11.26],[57.50,-20.16]] },
    focus: [79.85,6.93], description: "郑和多次航行涉及的部分印度洋节点示意；不代表某一次航行的完整精确航迹。"
  },
  {
    id: "history-opium-war-humen", name: "虎门及珠江口（鸦片战争相关区域）", aliases: ["鸦片战争 虎门", "虎门销烟", "鸦片战争珠江口"],
    geometry: { type: "Point", coordinates: [113.67,22.82] }, focus: [113.67,22.82],
    description: "虎门及珠江口历史地理定位；1839年虎门销烟与1840年鸦片战争是前后相关但不同的事件。"
  },
  {
    id: "history-wuchang-uprising", name: "武昌起义相关区域", aliases: ["辛亥革命 武昌起义", "武昌起义", "辛亥革命"],
    geometry: { type: "Point", coordinates: [114.30,30.55] }, focus: [114.30,30.55],
    description: "1911年武昌起义相关区域定位；辛亥革命随后扩展至全国多地。"
  },
  {
    id: "history-may-fourth-beijing", name: "北京五四运动相关空间", aliases: ["五四运动 北京", "五四运动", "May Fourth Movement"],
    geometry: { type: "Point", coordinates: [116.397,39.904] }, focus: [116.397,39.904],
    description: "1919年北京学生运动相关城市空间的概略定位，不代表唯一集会点。"
  },
  {
    id: "history-long-march-route", name: "中央红军长征主要节点（概略）", aliases: ["红军长征路线", "长征路线", "Long March route"],
    geometry: { type: "LineString", coordinates: [[116.02,25.87],[105.08,27.69],[102.23,26.89],[107.98,36.58]] },
    focus: [105.08,27.69], description: "中央红军长征若干主要节点的概略连线；不同红军部队路线不同，实际行程远比直线复杂。"
  },
  {
    id: "history-prc-founding", name: "北京天安门广场（开国大典地点）", aliases: ["中华人民共和国成立 天安门", "开国大典", "天安门广场"],
    geometry: { type: "Point", coordinates: [116.397,39.903] }, focus: [116.397,39.903],
    description: "1949年开国大典举行地点；此点用于定位仪式场所，不代表国家建立的全部历史进程。"
  },
  {
    id: "history-athens", name: "古代雅典城邦中心", aliases: ["古代雅典民主", "雅典民主", "Ancient Athens"],
    geometry: { type: "Point", coordinates: [23.7257,37.9715] }, focus: [23.7257,37.9715],
    description: "古代雅典城邦的城市级定位；民主制度的参与范围受到公民身份限制。"
  },
  {
    id: "history-florence-renaissance", name: "文艺复兴时期佛罗伦萨", aliases: ["文艺复兴 佛罗伦萨", "佛罗伦萨文艺复兴", "Renaissance Florence"],
    geometry: { type: "Point", coordinates: [11.2558,43.7696] }, focus: [11.2558,43.7696],
    description: "意大利文艺复兴的重要中心之一，不意味着文艺复兴只发生于佛罗伦萨。"
  },
  {
    id: "history-french-revolution-paris", name: "法国大革命时期巴黎", aliases: ["法国大革命 巴黎", "法国大革命", "French Revolution Paris"],
    geometry: { type: "Point", coordinates: [2.3522,48.8566] }, focus: [2.3522,48.8566],
    description: "法国大革命核心城市空间的概略定位；革命进程涉及多个阶段与地点。"
  },
  {
    id: "history-industrial-manchester", name: "工业革命时期曼彻斯特", aliases: ["英国工业革命 曼彻斯特", "工业革命曼彻斯特", "Industrial Revolution Manchester"],
    geometry: { type: "Point", coordinates: [-2.2426,53.4808] }, focus: [-2.2426,53.4808],
    description: "英国工业化的重要城市之一；工业革命并非只发生于曼彻斯特。"
  },
  {
    id: "history-october-petrograd", name: "彼得格勒（今圣彼得堡）", aliases: ["十月革命 彼得格勒", "彼得格勒", "October Revolution Petrograd"],
    geometry: { type: "Point", coordinates: [30.3351,59.9343] }, focus: [30.3351,59.9343],
    description: "1917年十月革命的核心城市；当时城市名称为彼得格勒。"
  },
  {
    id: "history-sarajevo", name: "萨拉热窝拉丁桥附近", aliases: ["萨拉热窝事件", "萨拉热窝", "Assassination of Franz Ferdinand"],
    geometry: { type: "Point", coordinates: [18.4131,43.8563] }, focus: [18.4131,43.8563],
    description: "1914年斐迪南大公夫妇遇刺事件的相关地点；该事件是第一次世界大战的直接导火线，而非唯一根源。"
  },
  {
    id: "history-berlin-wall", name: "柏林墙遗址城市段（概略）", aliases: ["柏林墙", "柏林墙遗址", "Berlin Wall"],
    geometry: { type: "MultiLineString", coordinates: [[[13.3777,52.5163],[13.3900,52.5180],[13.4050,52.5200]],[[13.3880,52.5070],[13.4000,52.5100],[13.4140,52.5130]]] },
    focus: [13.397,52.514], description: "柏林墙遗址若干城市段的示意线，不是柏林墙全线的精确复原。"
  },

];

const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/[\s·、，。]/g, "");

export function searchMap(query: MapSearchQuery): MapSearchResult | null {
  const needle = normalize(query);
  if (!needle) return null;

  const exact = features.filter(feature =>
    [feature.name, ...feature.aliases].some(alias => normalize(alias) === needle)
  );
  const matches = exact.length ? exact : features.filter(feature =>
    [feature.name, ...feature.aliases].some(alias => {
      const candidate = normalize(alias);
      return candidate.includes(needle) || needle.includes(candidate);
    })
  );
  if (!matches.length) return null;

  // A compound historical query can resolve to several named sites.
  const grouped = needle.includes("安史之乱")
    ? features.filter(feature => feature.id.startsWith("an-lushan-"))
    : matches;
  const primary = grouped[0];
  return {
    query,
    label: primary.name,
    focus: primary.focus,
    features: grouped,
  };
}
