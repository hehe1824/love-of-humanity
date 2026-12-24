import * as THREE from "three";

export type MapLayerId = "water" | "rivers" | "boundaries" | "roads" | "railways" | "settlements";
type Position = [number, number] | [number, number, number];
type Geometry =
  | { type: "Point"; coordinates: Position }
  | { type: "MultiPoint"; coordinates: Position[] }
  | { type: "LineString"; coordinates: Position[] }
  | { type: "MultiLineString"; coordinates: Position[][] }
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] }
  | { type: "GeometryCollection"; geometries: Geometry[] };
interface Feature { type: "Feature"; geometry: Geometry | null; properties?: Record<string, string | number | boolean | null> }
interface Collection { type: "FeatureCollection"; features: Feature[] }
interface Definition { id: MapLayerId; file: string; color: number; opacity: number; minZoom: number; maxZoom: number; }
const DEFINITIONS: Definition[] = [
  { id: "water", file: "water.geojson", color: 0x9bcde2, opacity: .86, minZoom: 0, maxZoom: 1 },
  { id: "rivers", file: "rivers.geojson", color: 0x58a9d0, opacity: .94, minZoom: 0, maxZoom: 1 },
  { id: "boundaries", file: "boundaries.geojson", color: 0x8095aa, opacity: .62, minZoom: 0, maxZoom: 1 },
  { id: "roads", file: "roads.geojson", color: 0xd7ad8c, opacity: .92, minZoom: .22, maxZoom: 1 },
  { id: "railways", file: "railways.geojson", color: 0x73899b, opacity: .86, minZoom: .38, maxZoom: 1 },
  { id: "settlements", file: "settlements.geojson", color: 0x405b73, opacity: 1, minZoom: .04, maxZoom: 1 }
];
const RADIUS = 1.294;
const MAP_WIDTH = 4.9, MAP_HEIGHT = 2.45, LIFT = .012;
const VERTEX = `
uniform float uMapBlend;
attribute vec2 aGeo;
void main() {
  float lon = radians(aGeo.x), lat = radians(aGeo.y);
  vec3 spherePosition = vec3(-cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon))*${RADIUS.toFixed(3)};
  vec3 mapPosition = vec3((aGeo.x/360.0)*${MAP_WIDTH.toFixed(2)}, (aGeo.y/180.0)*${MAP_HEIGHT.toFixed(2)}, 0.018);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(spherePosition,mapPosition,uMapBlend),1.0);
  gl_PointSize = 4.0;
}`;
const FRAGMENT = `
uniform vec3 uColor; uniform float uOpacity;
void main(){ gl_FragColor=vec4(uColor,uOpacity); }`;
function valid(p: Position): boolean { return Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] >= -90 && p[1] <= 90; }
function geoPosition(p: Position, lift = LIFT): number[] {
  const lon=THREE.MathUtils.degToRad(p[0]), lat=THREE.MathUtils.degToRad(p[1]), r=RADIUS+lift;
  return [-Math.cos(lat)*Math.sin(lon)*r, Math.sin(lat)*r, Math.cos(lat)*Math.cos(lon)*r];
}
function addGeoAttribute(g: THREE.BufferGeometry, coordinates: Position[]) {
  const values:number[]=[]; for(const p of coordinates) values.push(p[0],p[1]);
  g.setAttribute("aGeo",new THREE.Float32BufferAttribute(values,2));
}
function lineGeometry(lines: Position[][]): THREE.BufferGeometry | null {
  const positions:number[]=[], coords:Position[]=[];
  for(const line of lines) {
    let prev:Position|null=null;
    for(const p of line) {
      if(!valid(p)){prev=null;continue;}
      if(prev && Math.abs(p[0]-prev[0])<=180) {
        positions.push(...geoPosition(prev),...geoPosition(p)); coords.push(prev,p);
      }
      prev=p;
    }
  }
  if(!coords.length)return null;
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));addGeoAttribute(g,coords);return g;
}
function polygonGeometry(polygons: Position[][][]): THREE.BufferGeometry | null {
  const positions:number[]=[], coords:Position[]=[];
  for(const rings of polygons) {
    if(!rings.length)continue;
    const clean=rings.map(r=>r.filter(valid).filter((p,i,a)=>i===0||Math.abs(p[0]-a[i-1][0])<=180));
    const outer=clean[0]; if(outer.length<3)continue;
    // Avoid triangulating polygons that cross the date line; the data-preparation step
    // must split those features into antimeridian-safe pieces.
    if(outer.some((p,i)=>Math.abs(p[0]-outer[(i+1)%outer.length][0])>180))continue;
    const contour=outer.map(p=>new THREE.Vector2(p[0],p[1]));
    const holes=clean.slice(1).filter(r=>r.length>=3).map(r=>r.map(p=>new THREE.Vector2(p[0],p[1])));
    const faces=THREE.ShapeUtils.triangulateShape(contour,holes);
    const flattened=[...outer,...clean.slice(1).filter(r=>r.length>=3).flat()];
    for(const face of faces)for(const index of face){const p=flattened[index];positions.push(...geoPosition(p,.008));coords.push(p);}
  }
  if(!coords.length)return null;
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));addGeoAttribute(g,coords);g.computeVertexNormals();return g;
}
function collect(geometry: Geometry, lines: Position[][], polygons: Position[][][], points: Position[]) {
  switch(geometry.type) {
    case "LineString": lines.push(geometry.coordinates);break;
    case "MultiLineString": lines.push(...geometry.coordinates);break;
    case "Polygon": polygons.push(geometry.coordinates);break;
    case "MultiPolygon": polygons.push(...geometry.coordinates);break;
    case "Point": points.push(geometry.coordinates);break;
    case "MultiPoint": points.push(...geometry.coordinates);break;
    case "GeometryCollection": for(const child of geometry.geometries)collect(child,lines,polygons,points);break;
  }
}
function featureMinZoom(id:MapLayerId,props:Record<string,string|number|boolean|null>|undefined):number {
  const cls=String(props?.class??props?.featurecla??props?.type??props?.featurecla_??"").toLowerCase();
  if(id==="roads") {
    if(/(residential|unclassified|service|track|path|footway|minor)/.test(cls))return .82;
    if(/(secondary|tertiary|road)/.test(cls))return .52;
    return .22;
  }
  if(id==="railways")return .42;
  if(id==="boundaries")return /(admin-1|province|state)/.test(cls)? .48 : 0;
  if(id==="settlements") {
    const rank=Number(props?.scalerank??props?.rank??props?.labelrank??99);
    const pop=Number(props?.pop_max??props?.population??0);
    if(rank<=4||pop>=500000||/capital/.test(cls))return .04;
    if(rank<=7||pop>=100000)return .38;
    return .72;
  }
  if(id==="rivers") {
    const rank=Number(props?.scalerank??props?.rank??99);
    return rank<=4?0:rank<=7?.38:.72;
  }
  return 0;
}
