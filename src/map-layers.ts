import * as THREE from "three";

export type MapLayerId = "water" | "coastlines" | "boundaries" | "roads" | "railways" | "settlements";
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

const geoJsonCache=new Map<string,Promise<Collection>>();
export function loadMapLayerData(file:string):Promise<Collection> {
  const existing=geoJsonCache.get(file);
  if(existing)return existing;
  const pending=fetch(`/data/map/layers/${encodeURIComponent(file)}`).then(async response=>{
    if(!response.ok)throw new Error("Map layer HTTP "+response.status+": "+file);
    return await response.json() as Collection;
  }).catch(error=>{
    geoJsonCache.delete(file);
    throw error;
  });
  geoJsonCache.set(file,pending);
  return pending;
}

export function releaseMapLayerData(file:string):void {
  geoJsonCache.delete(file);
}
interface Definition { id: MapLayerId; file: string; color: number; opacity: number; minZoom: number; maxZoom: number; }
const DEFINITIONS: Definition[] = [
  { id: "water", file: "water.geojson", color: 0x3f91c8, opacity: .94, minZoom: 0, maxZoom: 1 },
  { id: "coastlines", file: "coastlines.geojson", color: 0x246b9b, opacity: .95, minZoom: 0, maxZoom: 1 },
  { id: "boundaries", file: "boundaries.geojson", color: 0x8095aa, opacity: .62, minZoom: 0, maxZoom: 1 },
  { id: "roads", file: "roads.geojson", color: 0xd7ad8c, opacity: .92, minZoom: .22, maxZoom: 1 },
  { id: "railways", file: "railways.geojson", color: 0x73899b, opacity: .86, minZoom: .38, maxZoom: 1 },
  { id: "settlements", file: "settlements.geojson", color: 0x405b73, opacity: 1, minZoom: .04, maxZoom: 1 }
];
const RADIUS = 1.282;
const LIFT = .002;
const VERTEX = `
attribute vec2 aGeo;
void main() {
  float lon = radians(aGeo.x), lat = radians(aGeo.y);
  vec3 spherePosition = vec3(-cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon))*${RADIUS.toFixed(3)};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(spherePosition,1.0);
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
    for(const face of faces)for(const index of face){const p=flattened[index];positions.push(...geoPosition(p,.002));coords.push(p);}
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
  private loading=new Set<MapLayerId>();
  private failed=new Set<MapLayerId>();
  private settlementRoot:THREE.Group|null=null;
  private settlementLabels:{text:string;priority:number;point:Position;minZoom:number}[]=[];
  private settlementLabelCursor=0;
  private occupiedLabels=new Map<string,Position[]>();
  private settlementLabelCount=0;
  private labelBuildTimer:number|undefined;
  // Start below the valid zoom range so the first setZoom(0) performs
  // initial threshold loading instead of being treated as a redundant update.
  private zoom=-1;
  private disposed=false;
  constructor(private globe:THREE.Group,private onInvalidate:()=>void=()=>{}) {
    this.group.name="geographic-overlays";this.globe.add(this.group);
    for(const d of DEFINITIONS){
      this.materials.set(d.id,new THREE.ShaderMaterial({
        vertexShader:VERTEX,fragmentShader:FRAGMENT,transparent:d.opacity<1,depthWrite:false,
        side:d.id==="water"?THREE.DoubleSide:THREE.FrontSide,
        uniforms:{uColor:{value:new THREE.Color(d.color)},uOpacity:{value:d.opacity}}
      }));
      this.visible.set(d.id,true);
    }
  }
  async load():Promise<void>{
    // Load only the global reference layers at startup. Dense overlays are
    // fetched when their zoom threshold is reached or the user enables them.
    const baseLayers=DEFINITIONS.filter(d=>d.id==="water"||d.id==="coastlines"||d.id==="boundaries");
    await Promise.all(baseLayers.map(d=>this.loadLayer(d)));
  }
  private async loadLayer(d:Definition):Promise<void>{
    if(this.disposed||this.loaded.has(d.id)||this.loading.has(d.id)||this.failed.has(d.id))return;
    this.loading.add(d.id);
    try{
      let data:Collection;
      try{data=await loadMapLayerData(d.file);}
      catch(error){
        this.failed.add(d.id);
        console.warn(`Map layer ${d.id} unavailable`,error);
        return;
      }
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
        if(d.id==="water"){
          if(polygons.length){const geometry=polygonGeometry(polygons);if(geometry){const mesh=new THREE.Mesh(geometry,this.materials.get(d.id)!);mesh.renderOrder=1;mesh.userData.minZoom=minZoom;root.add(mesh);}}
          if(lines.length)lineBuckets[0].push(...lines);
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
      if(d.id!=="settlements"){
        for(let tier=0;tier<lineBuckets.length;tier++){
          const geometry=lineGeometry(lineBuckets[tier]);if(!geometry)continue;
          const object=new THREE.LineSegments(geometry,this.materials.get(d.id)!);
          object.renderOrder=d.id==="water"?2:3;
          const thresholds=d.id==="roads"?[.22,.52,.82]:d.id==="railways"?[.42,.62,.82]:d.id==="boundaries"?[0,.48,.72]:[0,0,0];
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
            const p=bucket[index],position=geoPosition(p,.003);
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
      if(d.id==="settlements"){
        labels.sort((a,b)=>b.priority-a.priority);
        this.settlementRoot=root;
        this.settlementLabels=labels;
        this.settlementLabelCursor=0;
        this.occupiedLabels.clear();
        this.settlementLabelCount=0;
      }
      if(this.disposed){root.traverse(child=>{const item=child as THREE.Object3D & {geometry?:THREE.BufferGeometry;material?:THREE.Material|THREE.Material[]};item.geometry?.dispose();const material=item.material;if(material)for(const entry of Array.isArray(material)?material:[material])entry.dispose();});return;}
      this.loaded.add(d.id);
      if(root.children.length){
        this.objects.set(d.id,root);this.group.add(root);this.applyZoom();this.onInvalidate();
        if(d.id==="settlements")this.buildSettlementLabelsForZoom();
      }
    }catch(error){
      this.failed.add(d.id);
      console.warn(`Map layer ${d.id} failed to load`,error);
    }
    finally{
      this.loading.delete(d.id);
      releaseMapLayerData(d.file);
    }
  }
  private buildSettlementLabelsForZoom():void {
    if(this.disposed||this.visible.get("settlements")===false||!this.settlementRoot)return;
    const maxLabels=1200;
    // Canvas texture creation is relatively expensive. Build a small batch per
    // task instead of creating hundreds of sprites in one animation frame.
    let processed=0;
    const batchSize=24;
    while(this.settlementLabelCursor<this.settlementLabels.length&&this.settlementLabelCount<maxLabels&&processed<batchSize){
      const item=this.settlementLabels[this.settlementLabelCursor];
      if(item.minZoom>this.zoom)break;
      this.settlementLabelCursor++;
      processed++;
      const [lon,lat]=item.point,gx=Math.floor((lon+180)/5),gy=Math.floor((lat+90)/3);
      let collision=false;
      for(let dx=-1;dx<=1&&!collision;dx++)for(let dy=-1;dy<=1&&!collision;dy++){
        for(const p of this.occupiedLabels.get(gx+dx+":"+ (gy+dy))??[]){
          if(Math.abs(p[0]-lon)<5&&Math.abs(p[1]-lat)<3){collision=true;break;}
        }
      }
      if(collision)continue;
      const key=gx+":"+gy,bucket=this.occupiedLabels.get(key)??[];
      bucket.push(item.point);this.occupiedLabels.set(key,bucket);
      const sprite=makeLabel(item.text,DEFINITIONS.find(d=>d.id==="settlements")!.color);
      const labelPos=geoPosition(item.point,.004);
      sprite.scale.multiplyScalar(item.minZoom<.1?1.15:item.minZoom<.5?1:.85);
      sprite.position.set(labelPos[0],labelPos[1],labelPos[2]);
      sprite.userData.geo=item.point;sprite.userData.lift=.004;sprite.userData.minZoom=item.minZoom;
      this.settlementRoot.add(sprite);
      this.settlementLabelCount++;
    }
    if(processed>0)this.onInvalidate();
    const hasEligibleLabels=this.settlementLabelCursor<this.settlementLabels.length&&
      this.settlementLabelCount<maxLabels&&this.settlementLabels[this.settlementLabelCursor].minZoom<=this.zoom;
    if(hasEligibleLabels&&this.labelBuildTimer===undefined){
      this.labelBuildTimer=window.setTimeout(()=>{
        this.labelBuildTimer=undefined;
        this.buildSettlementLabelsForZoom();
      },16);
    }
  }

  setZoom(value:number):void{
    const nextZoom=THREE.MathUtils.clamp(value,0,1);
    // GlobeView calls this during animation frames. Layer visibility and label
    // work are discrete zoom-dependent operations, so avoid repeating them
    // when the zoom has not moved enough to change a meaningful threshold.
    if(Math.abs(nextZoom-this.zoom)<0.001)return;
    this.zoom=nextZoom;
    this.buildSettlementLabelsForZoom();
    for(const d of DEFINITIONS){
      if(this.visible.get(d.id)!==false&&this.zoom>=d.minZoom&&!this.loaded.has(d.id)&&!this.loading.has(d.id)&&!this.failed.has(d.id)){
        void this.loadLayer(d);
      }
    }
    this.applyZoom();
  }
  private applyZoom():void{
    for(const d of DEFINITIONS){
      const root=this.objects.get(d.id);if(!root)continue;
      root.visible=(this.visible.get(d.id)??true)&&this.zoom>=d.minZoom&&this.zoom<=d.maxZoom;
      root.children.forEach(child=>{child.visible=this.zoom>=Number(child.userData.minZoom??0);});
    }
  }
  setLayerVisible(id:MapLayerId,value:boolean):void{
    this.visible.set(id,value);
    if(id==="settlements"&&value)this.buildSettlementLabelsForZoom();
    const definition=DEFINITIONS.find(item=>item.id===id);
    if(value&&definition){
      // An explicit user toggle is the retry action for a previously failed
      // optional local asset; ordinary animation frames never retry in a loop.
      this.failed.delete(id);
      if(this.zoom>=definition.minZoom&&!this.loaded.has(id)&&!this.loading.has(id)){
        void this.loadLayer(definition);
      }
    }
    this.applyZoom();
  }
  isLayerLoaded(id:MapLayerId):boolean{return this.loaded.has(id);}
  dispose():void{
    if(this.disposed)return;this.disposed=true;
    if(this.labelBuildTimer!==undefined){window.clearTimeout(this.labelBuildTimer);this.labelBuildTimer=undefined;}
    this.group.traverse(child=>{
      const renderable=child as THREE.Object3D & {geometry?:THREE.BufferGeometry;material?:THREE.Material|THREE.Material[]};
      renderable.geometry?.dispose();
      const material=renderable.material;
      if(material)for(const item of Array.isArray(material)?material:[material]){
        if(item instanceof THREE.SpriteMaterial)item.map?.dispose();
        item.dispose();
      }
    });
    this.group.removeFromParent();this.objects.clear();this.materials.clear();this.loaded.clear();this.loading.clear();this.failed.clear();
    this.settlementRoot=null;this.settlementLabels=[];this.occupiedLabels.clear();this.settlementLabelCount=0;
  }
}
