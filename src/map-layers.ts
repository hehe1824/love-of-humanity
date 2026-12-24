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
  vec3 mapPosition = vec3((-aGeo.x/360.0)*${MAP_WIDTH.toFixed(2)}, (aGeo.y/180.0)*${MAP_HEIGHT.toFixed(2)}, 0.018);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(spherePosition,mapPosition,uMapBlend),1.0);
  gl_PointSize = 4.0;
}`;
const FRAGMENT = `
uniform vec3 uColor; uniform float uOpacity;
void main(){ gl_FragColor=vec4(uColor,uOpacity); }`;
function valid(p: Position): boolean {
  return Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
    p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90;
}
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
    const clean=rings.map(r=>{
      const points=r.filter(valid).filter((p,i,a)=>i===0||Math.abs(p[0]-a[i-1][0])<=180);
      if(points.length>2&&points[0][0]===points[points.length-1][0]&&points[0][1]===points[points.length-1][1])points.pop();
      return points;
    });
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
function property(props:Record<string,string|number|boolean|null>|undefined,...names:string[]):string|number|boolean|null|undefined {
  if(!props)return undefined;
  for(const name of names){
    const key=Object.keys(props).find(candidate=>candidate.toLowerCase()===name.toLowerCase());
    if(key!==undefined)return props[key];
  }
  return undefined;
}
function featureMinZoom(id:MapLayerId,props:Record<string,string|number|boolean|null>|undefined):number {
  const cls=String(property(props,"class","featurecla","type","featurecla_")??"").toLowerCase();
  if(id==="roads") {
    if(/(residential|unclassified|service|track|path|footway|minor)/.test(cls))return .82;
    if(/(secondary|tertiary|road)/.test(cls))return .52;
    return .22;
  }
  if(id==="railways")return .42;
  if(id==="boundaries")return /(admin-1|province|state)/.test(cls)? .48 : 0;
  if(id==="settlements") {
    const rank=Number(property(props,"scalerank","labelrank","rank","rank_max")??99);
    const pop=Number(property(props,"pop_max","population")??0);
    if(rank<=4||pop>=500000||/capital/.test(cls))return .04;
    if(rank<=7||pop>=100000)return .38;
    return .72;
  }
  if(id==="rivers") {
    const rank=Number(property(props,"scalerank","labelrank","rank","rank_max")??99);
    return rank<=4?0:rank<=7?.38:.72;
  }
  return 0;

}
function labelText(props:Record<string,string|number|boolean|null>|undefined):string {
  const raw=property(props,"name_en","name","nameascii","NAME");
  return typeof raw==="string"?raw.trim():"";
}
function makeLabel(text:string,color:number):THREE.Sprite {
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d")!;
  const font="600 28px Segoe UI, Microsoft YaHei, sans-serif";ctx.font=font;
  canvas.width=Math.max(48,Math.min(512,Math.ceil(ctx.measureText(text).width+22)));canvas.height=48;
  ctx.font=font;ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.strokeStyle="rgba(248,251,253,.92)";ctx.lineWidth=8;ctx.lineJoin="round";ctx.strokeText(text,canvas.width/2,24);
  ctx.fillStyle=`#${color.toString(16).padStart(6,"0")}`;ctx.fillText(text,canvas.width/2,24);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,depthTest:true});
  const sprite=new THREE.Sprite(material);sprite.scale.set(canvas.width/900,canvas.height/900,1);sprite.userData.label=true;return sprite;
}
export class MapLayerRenderer {
  readonly group=new THREE.Group();
  private materials=new Map<MapLayerId,THREE.ShaderMaterial>();
  private objects=new Map<MapLayerId,THREE.Group>();
  private visible=new Map<MapLayerId,boolean>();
  private loaded=new Set<MapLayerId>();
  private zoom=0;
  private disposed=false;
  constructor(private globe:THREE.Group) {
    this.group.name="geographic-overlays";this.globe.add(this.group);
    for(const d of DEFINITIONS){
      this.materials.set(d.id,new THREE.ShaderMaterial({
        vertexShader:VERTEX,fragmentShader:FRAGMENT,transparent:d.opacity<1,depthWrite:false,
        side:d.id==="water"?THREE.DoubleSide:THREE.FrontSide,
        uniforms:{uMapBlend:{value:0},uColor:{value:new THREE.Color(d.color)},uOpacity:{value:d.opacity}}
      }));
      this.visible.set(d.id,true);
    }
  }
  async load():Promise<void>{await Promise.all(DEFINITIONS.map(d=>this.loadLayer(d)));}
  private async loadLayer(d:Definition):Promise<void>{
    try{
      const response=await fetch(`/data/map/layers/${d.file}`);
      if(!response.ok){console.warn(`Map layer ${d.id} unavailable: HTTP ${response.status}`);return;}
      const data=await response.json() as Collection;
      if(this.disposed)return;
      if(data.type!=="FeatureCollection"||!Array.isArray(data.features))throw new Error("Invalid GeoJSON FeatureCollection");
      const root=new THREE.Group();
      const labels:{text:string;priority:number;point:Position;minZoom:number}[]=[];
      const lineBuckets:Position[][][]=[[],[],[]];
      const settlementBuckets:Position[][]=[[],[],[]];
      for(const feature of data.features){
        if(!feature?.geometry)continue;
        const lines:Position[][]=[],polygons:Position[][][]=[],points:Position[]=[];
        collect(feature.geometry,lines,polygons,points);
        const minZoom=featureMinZoom(d.id,feature.properties);
        if(d.id==="water"&&polygons.length){
          const geometry=polygonGeometry(polygons);
          if(geometry){const mesh=new THREE.Mesh(geometry,this.materials.get(d.id)!);mesh.renderOrder=1;mesh.userData.minZoom=minZoom;root.add(mesh);}
        } else if(d.id==="settlements"){
          const tier=minZoom>=.7?2:minZoom>=.35?1:0;
          for(const p of points.filter(valid)){
            settlementBuckets[tier].push(p);
            const name=labelText(feature.properties);
            if(name)labels.push({text:name,priority:100-minZoom*100,point:p,minZoom});
          }
        } else if(lines.length){
          const tier=minZoom>=.7?2:minZoom>=.35?1:0;lineBuckets[tier].push(...lines);
        }
      }
      if(d.id!=="water"&&d.id!=="settlements"){
        for(let tier=0;tier<lineBuckets.length;tier++){
          const geometry=lineGeometry(lineBuckets[tier]);if(!geometry)continue;
          const object=new THREE.LineSegments(geometry,this.materials.get(d.id)!);
          object.renderOrder=d.id==="rivers"?2:3;
          const thresholds=d.id==="roads"?[.22,.52,.82]:d.id==="railways"?[.42,.62,.82]:d.id==="boundaries"?[0,.48,.72]:[0,.38,.72];
          object.userData.minZoom=thresholds[tier];
          root.add(object);
        }
      }
      if(d.id==="settlements"){
        const symbolGeometry=new THREE.CircleGeometry(.006,8);
        const symbolColors=[0x344f6d,0x58728d,0x8a9caf];
        const symbolScales=[1.45,1.05,.78];
        const thresholds=[.04,.38,.72];
        const dummy=new THREE.Object3D();
        for(let tier=0;tier<settlementBuckets.length;tier++){
          const bucket=settlementBuckets[tier];if(!bucket.length)continue;
          const symbolMaterial=new THREE.MeshBasicMaterial({color:symbolColors[tier],side:THREE.DoubleSide,depthWrite:false});
          const instances=new THREE.InstancedMesh(symbolGeometry,symbolMaterial,bucket.length);
          for(let index=0;index<bucket.length;index++){
            const p=bucket[index],position=geoPosition(p,.018);
            dummy.position.set(position[0],position[1],position[2]);
            dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(position[0],position[1],position[2]).normalize());
            dummy.scale.setScalar(symbolScales[tier]);
            dummy.updateMatrix();instances.setMatrixAt(index,dummy.matrix);
          }
          instances.instanceMatrix.needsUpdate=true;
          instances.userData.geoPoints=bucket;instances.userData.kind="instancedSymbols";instances.userData.minZoom=thresholds[tier];instances.userData.symbolScale=symbolScales[tier];
          root.add(instances);
        }
      }
      labels.sort((a,b)=>b.priority-a.priority);
      const occupied=new Map<string,Position[]>();
      for(const item of labels){
        const [lon,lat]=item.point,gx=Math.floor((lon+180)/5),gy=Math.floor((lat+90)/3);
        let collision=false;
        for(let dx=-1;dx<=1&&!collision;dx++)for(let dy=-1;dy<=1&&!collision;dy++){
          for(const p of occupied.get(`${gx+dx}:${gy+dy}`)??[]){
            if(Math.abs(p[0]-lon)<5&&Math.abs(p[1]-lat)<3){collision=true;break;}
          }
        }
        if(collision)continue;
        const key=`${gx}:${gy}`,bucket=occupied.get(key)??[];bucket.push(item.point);occupied.set(key,bucket);
        const sprite=makeLabel(item.text,d.color),labelPos=geoPosition(item.point,.025);
        sprite.scale.multiplyScalar(item.minZoom<.1?1.15:item.minZoom<.5?1:.85);
        sprite.position.set(labelPos[0],labelPos[1],labelPos[2]);sprite.userData.geo=item.point;sprite.userData.lift=.025;sprite.userData.minZoom=item.minZoom;
        root.add(sprite);
      }
      if(this.disposed){root.traverse(child=>{const item=child as THREE.Object3D & {geometry?:THREE.BufferGeometry;material?:THREE.Material|THREE.Material[]};item.geometry?.dispose();const material=item.material;if(material)for(const entry of Array.isArray(material)?material:[material])entry.dispose();});return;}
      if(root.children.length){
        this.objects.set(d.id,root);this.group.add(root);this.loaded.add(d.id);this.applyZoom();
      }
    }catch(error){console.warn(`Map layer ${d.id} failed to load`,error);}
  }
  setProjectionBlend(value:number):void{
    const blend=THREE.MathUtils.clamp(value,0,1);
    for(const material of this.materials.values())material.uniforms.uMapBlend.value=blend;
    for(const root of this.objects.values())root.traverse(child=>{
      const points=child.userData.geoPoints as Position[]|undefined;
      if(points&&child instanceof THREE.InstancedMesh){
        const dummy=new THREE.Object3D(),flatRotation=new THREE.Quaternion();
        for(let index=0;index<points.length;index++){
          const geo=points[index],sphere=geoPosition(geo,.018),flat=[(-geo[0]/360)*MAP_WIDTH,(geo[1]/180)*MAP_HEIGHT,.018];
          dummy.position.set(THREE.MathUtils.lerp(sphere[0],flat[0],blend),THREE.MathUtils.lerp(sphere[1],flat[1],blend),THREE.MathUtils.lerp(sphere[2],flat[2],blend));
          dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(sphere[0],sphere[1],sphere[2]).normalize());
          dummy.quaternion.slerp(flatRotation,blend);dummy.scale.setScalar(Number(child.userData.symbolScale??1));dummy.updateMatrix();child.setMatrixAt(index,dummy.matrix);
        }
        child.instanceMatrix.needsUpdate=true;return;
      }
      const geo=child.userData.geo as Position|undefined;if(!geo)return;
      const sphere=geoPosition(geo,Number(child.userData.lift??.025)),flat=[(-geo[0]/360)*MAP_WIDTH,(geo[1]/180)*MAP_HEIGHT,.018];
      child.position.set(THREE.MathUtils.lerp(sphere[0],flat[0],blend),THREE.MathUtils.lerp(sphere[1],flat[1],blend),THREE.MathUtils.lerp(sphere[2],flat[2],blend));
    });
  }
  setZoom(value:number):void{this.zoom=THREE.MathUtils.clamp(value,0,1);this.applyZoom();}
  private applyZoom():void{
    for(const d of DEFINITIONS){
      const root=this.objects.get(d.id);if(!root)continue;
      root.visible=(this.visible.get(d.id)??true)&&this.zoom>=d.minZoom&&this.zoom<=d.maxZoom;
      root.children.forEach(child=>{child.visible=this.zoom>=Number(child.userData.minZoom??0);});
    }
  }
  setLayerVisible(id:MapLayerId,value:boolean):void{this.visible.set(id,value);this.applyZoom();}
  isLayerLoaded(id:MapLayerId):boolean{return this.loaded.has(id);}
  dispose():void{
    if(this.disposed)return;this.disposed=true;
    this.group.traverse(child=>{
      const renderable=child as THREE.Object3D & {geometry?:THREE.BufferGeometry;material?:THREE.Material|THREE.Material[]};
      renderable.geometry?.dispose();
      const material=renderable.material;
      if(material)for(const item of Array.isArray(material)?material:[material]){
        if(item instanceof THREE.SpriteMaterial)item.map?.dispose();
        item.dispose();
      }
    });
    this.group.removeFromParent();this.objects.clear();this.materials.clear();this.loaded.clear();
  }
}
