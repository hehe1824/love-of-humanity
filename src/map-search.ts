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
    id: "orange-isle",
    name: "长沙橘子洲",
    aliases: ["沁园春长沙", "橘子洲", "长沙"],
    geometry: { type: "Point", coordinates: [112.96, 28.18] },
    focus: [112.96, 28.18],
    description: "《沁园春·长沙》的重要地理背景。"
  }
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
