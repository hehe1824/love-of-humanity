import "./style.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import {
  attach, detach, setInteractive, startOcclusionMonitor, onOcclusionChanged,
  capabilities
} from "tauri-plugin-wallpaper";
import { GlobeView } from "./globe";
import { knowledge } from "./content";
import { KnowledgeScheduler } from "./scheduler";
import type { MapLayerId } from "./map-layers";

const byId = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
const globe = new GlobeView(byId<HTMLDivElement>("globe-host"));
const scheduler = new KnowledgeScheduler(knowledge);

interface SearchPlace {
  label:string; name:string; country:string; latitude:number; longitude:number;
  aliases:string[]; category?:string; kind:"city"|"attraction"|"geonames"; searchText?:string;
}
interface GeoNamesRecord { id:number; n:string; a?:string[]; c?:string; lat:number; lon:number; fc:string; ft:string; }
interface GeoNamesManifest {
  shard_count:number; shard_algorithm:string;
  shards:Array<{id:number;file:string;records:number;bytes:number}>;
}
let basePlaces:SearchPlace[]=[];
let searchBuckets=new Map<string,SearchPlace[]>();
let geoNamesManifest:GeoNamesManifest|null=null;
const geoNamesShardCache=new Map<number,SearchPlace[]>();
const pendingGeoNamesShards=new Map<number,Promise<void>>();
const MAX_CACHED_GEO_NAMES_SHARDS=8;
let placeSearchSequence=0;
const placeInput=byId<HTMLInputElement>("place-query");
const placeSuggestions=byId<HTMLDataListElement>("place-suggestions");
const placeSearchStatus=byId<HTMLSpanElement>("place-search-status");

function readProperty(properties:Record<string,unknown>,...keys:string[]):string {
  for(const key of keys){
    const found=Object.keys(properties).find(candidate=>candidate.toLowerCase()===key.toLowerCase());
    if(found){const value=properties[found];if(typeof value==="string"&&value.trim())return value.trim();}
  }
  return "";
}

function normalizePlaceQuery(value:string):string {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/[’‘]/g,"'").replace(/\\s+/g," ");
}

function searchInitials(terms:string[]):Set<string> {
  const initials=new Set<string>();
  for(const raw of terms){
    const term=normalizePlaceQuery(raw);
    if(!term)continue;
    const first=Array.from(term)[0];
    if(first)initials.add(first);
    for(const token of term.split(/[^\p{L}\p{N}]+/u)){
      const initial=Array.from(token)[0];
      if(initial)initials.add(initial);
    }
  }
  return initials;
}

function geoNamesShardForInitial(initial:string):number {
  const codepoint=Array.from(initial)[0]?.codePointAt(0)??0;
  return Math.imul(codepoint,2654435761)>>>24;
}

function rebuildSearchBuckets():void {
  const next=new Map<string,SearchPlace[]>();
  const add=(places:SearchPlace[])=>{
    for(const place of places){
      const terms=[place.label,place.name,...place.aliases];
      place.searchText=terms.map(normalizePlaceQuery).filter(Boolean).join("\\u0000");
      for(const initial of searchInitials(terms)){
        const bucket=next.get(initial)??[];
        bucket.push(place);
        next.set(initial,bucket);
      }
    }
  };
  add(basePlaces);
  for(const places of geoNamesShardCache.values())add(places);
  searchBuckets=next;
}

async function loadGeoNamesShard(initial:string):Promise<void> {
  if(!geoNamesManifest||geoNamesManifest.shard_count!==256||geoNamesManifest.shard_algorithm!=="multiplicative-hash-v1")return;
  const shardId=geoNamesShardForInitial(initial);
  const cached=geoNamesShardCache.get(shardId);
  if(cached){
    geoNamesShardCache.delete(shardId);
    geoNamesShardCache.set(shardId,cached);
    return;
  }
  const pending=pendingGeoNamesShards.get(shardId);
  if(pending)return pending;
  const descriptor=geoNamesManifest.shards.find(item=>item.id===shardId);
  if(!descriptor||descriptor.records===0)return;
  const task=(async()=>{
    const response=await fetch("/data/map/geonames/"+descriptor.file);
    if(!response.ok)throw new Error("GeoNames shard unavailable: "+response.status);
    if(typeof DecompressionStream==="undefined")throw new Error("This WebView does not support gzip decompression");
    const stream=response.body?.pipeThrough(new DecompressionStream("gzip"));
    if(!stream)throw new Error("GeoNames shard stream unavailable");
    const data=await new Response(stream).json() as {features?:GeoNamesRecord[]};
    if(!Array.isArray(data.features)||data.features.length!==descriptor.records){
      throw new Error("GeoNames shard count does not match its manifest");
    }
    const places:SearchPlace[]=data.features.filter(item=>item.n&&Number.isFinite(item.lat)&&Number.isFinite(item.lon))
      .map(item=>{
        const aliases=Array.isArray(item.a)?item.a.filter(value=>typeof value==="string"):[];
        const country=item.c??"";
        return {name:item.n,country,latitude:item.lat,longitude:item.lon,label:item.n+(country?" — "+country:""),
          aliases,category:item.fc+"."+item.ft,kind:"geonames" as const};
      });
    geoNamesShardCache.set(shardId,places);
    while(geoNamesShardCache.size>MAX_CACHED_GEO_NAMES_SHARDS){
      const oldest=geoNamesShardCache.keys().next().value;
      if(oldest===undefined)break;
      geoNamesShardCache.delete(oldest);
    }
    rebuildSearchBuckets();
  })();
  pendingGeoNamesShards.set(shardId,task);
  try{await task;}finally{pendingGeoNamesShards.delete(shardId);}
}

async function loadPlaceIndex() {
  const loadJson=async(path:string)=>{
    const response=await fetch(path);
    if(!response.ok)throw new Error("Index unavailable: "+response.status+" "+path);
    return response.json();
  };
  const [settlementResult,attractionResult,manifestResult]=await Promise.allSettled([
    loadJson("/data/map/layers/settlements.geojson"),
    loadJson("/data/map/attractions.json"),
    loadJson("/data/map/geonames/manifest.json")
  ]);
  const places:SearchPlace[]=[];
  if(settlementResult.status==="fulfilled"){
    const data=settlementResult.value as {features?:Array<{geometry?:{type?:string;coordinates?:number[]}|null;properties?:Record<string,unknown>}>};
    for(const feature of data.features??[]){
      if(feature.geometry?.type!=="Point"||!feature.geometry.coordinates)continue;
      const [longitude,latitude]=feature.geometry.coordinates;
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)continue;
      const props=feature.properties??{};
      const name=readProperty(props,"name_en","name","nameascii","NAME");
      if(!name)continue;
      const country=readProperty(props,"adm0name","sov0name","admin","country");
      places.push({name,country,latitude,longitude,label:country?name+" — "+country:name,aliases:[],kind:"city"});
    }
  }
  if(attractionResult.status==="fulfilled"){
    const data=attractionResult.value as {features?:Array<{name?:unknown;name_en?:unknown;aliases?:unknown;country?:unknown;country_en?:unknown;latitude?:unknown;longitude?:unknown;category?:unknown}>};
    for(const item of data.features??[]){
      const name=typeof item.name==="string"?item.name.trim():"";
      const latitude=Number(item.latitude),longitude=Number(item.longitude);
      if(!name||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)continue;
      const english=typeof item.name_en==="string"?item.name_en.trim():"";
      const country=typeof item.country==="string"?item.country:typeof item.country_en==="string"?item.country_en:"";
      const aliases=Array.isArray(item.aliases)?item.aliases.filter((value):value is string=>typeof value==="string"&&value.trim().length>0):[];
      const category=typeof item.category==="string"?item.category:"";
      const categoryNames:Record<string,string>={beach:"海滩",mountain:"山峰",mountain_range:"山脉",waterfall:"瀑布",lake:"湖泊",island:"岛屿",archipelago:"群岛",cave:"洞穴",volcano:"火山",glacier:"冰川",desert:"沙漠",canyon:"峡谷",fjord:"峡湾",bay:"海湾",reef:"珊瑚礁",river:"河流",national_park:"国家公园",protected_area:"自然保护区",nature_reserve:"自然保护区",park:"公园",hot_spring:"温泉",geyser:"间歇泉",museum:"博物馆",historic_site:"历史遗址",castle:"城堡",place_of_worship:"宗教建筑",monument:"纪念碑",architectural_structure:"建筑",bridge:"桥梁",tower:"塔",lighthouse:"灯塔",zoo:"动物园",botanical_garden:"植物园",amusement_park:"游乐园",stadium:"体育场",tourist_attraction:"景点",world_heritage_site:"世界遗产"};
      const categoryZh=categoryNames[category]||"景点";
      const contextualAliases=country?[country+categoryZh,country+" "+categoryZh]:[];
      places.push({name:english||name,country,latitude,longitude,label:"景点 · "+name+(country?" — "+country:""),
        aliases:[name,...(english?[english]:[]),...aliases,...contextualAliases],category,kind:"attraction"});
    }
  }
  basePlaces=places;
  if(manifestResult.status==="fulfilled"){
    const manifest=manifestResult.value as GeoNamesManifest;
    if(manifest.shard_count===256&&manifest.shard_algorithm==="multiplicative-hash-v1"&&Array.isArray(manifest.shards)){
      geoNamesManifest=manifest;
    }
  }
  rebuildSearchBuckets();
  placeSearchStatus.textContent="离线基础索引："+places.length.toLocaleString()+" 个地点；GeoNames 将按查询分片加载";
  if(settlementResult.status==="rejected"&&attractionResult.status==="rejected"&&manifestResult.status==="rejected"){
    placeSearchStatus.textContent="离线地点索引暂不可用";
    console.warn("Offline place indexes unavailable",settlementResult.reason,attractionResult.reason,manifestResult.reason);
  }else if(!places.length&&!geoNamesManifest){
    placeSearchStatus.textContent="离线地点索引不完整";
  }
}

async function updatePlaceSuggestions() {
  const query=normalizePlaceQuery(placeInput.value);
  const request=++placeSearchSequence;
  placeSuggestions.replaceChildren();
  if(query.length<2)return;
  try{await loadGeoNamesShard(Array.from(query)[0]);}
  catch(error){console.warn("GeoNames search shard failed to load",error);}
  if(request!==placeSearchSequence||query!==normalizePlaceQuery(placeInput.value))return;
  const first=Array.from(query)[0];
  const rawMatches=(searchBuckets.get(first)??[]).filter(place=>place.searchText?.includes(query));
  const matches=rawMatches.filter((place,index,array)=>array.findIndex(other=>
    other.kind===place.kind&&other.name===place.name&&other.country===place.country&&
    other.latitude===place.latitude&&other.longitude===place.longitude
  )===index).slice(0,24);
  for(const place of matches){
    const option=document.createElement("option");option.value=place.label;placeSuggestions.appendChild(option);
  }
  placeSearchStatus.textContent=matches.length?matches.length+" 个匹配地点":"未找到匹配地点";
}

async function focusSearchedPlace() {
  const query=normalizePlaceQuery(placeInput.value);
  const request=++placeSearchSequence;
  if(!query)return;
  try{await loadGeoNamesShard(Array.from(query)[0]);}
  catch(error){console.warn("GeoNames search shard failed to load",error);}
  if(request!==placeSearchSequence||query!==normalizePlaceQuery(placeInput.value))return;
  const first=Array.from(query)[0];
  const candidatesInBucket=searchBuckets.get(first)??[];
  const matches=(predicate:(place:SearchPlace)=>boolean)=>candidatesInBucket.filter(predicate);
  const exactLabel=matches(item=>normalizePlaceQuery(item.label)===query);
  const exactName=matches(item=>normalizePlaceQuery(item.name)===query||item.aliases.some(alias=>normalizePlaceQuery(alias)===query));
  const prefix=matches(item=>item.searchText?.split("\\u0000").some(term=>term.startsWith(query))??false);
  const partial=matches(item=>item.searchText?.includes(query)??false);
  const candidates=exactLabel.length?exactLabel:exactName.length?exactName:prefix.length?prefix:partial;
  if(!candidates.length){placeSearchStatus.textContent="没有找到该地点；可尝试中文名、英文名或别名";return;}
  const unique=candidates.filter((place,index,array)=>array.findIndex(other=>
    other.kind===place.kind&&other.name===place.name&&other.country===place.country&&
    other.latitude===place.latitude&&other.longitude===place.longitude
  )===index);
  if(unique.length>1){
    await updatePlaceSuggestions();
    placeSearchStatus.textContent="找到 "+unique.length+" 个同名或相似地点，请从建议中选择";
    return;
  }
  const place=unique[0];
  placeInput.value=place.label;
  globe.focusLocation(place.latitude,place.longitude,place.kind==="attraction"?0.72:0.56);
  userActiveUntil=Date.now()+45_000;
  byId("scene-title").textContent=place.kind==="attraction"?(place.aliases[0]||place.name):place.name;
  byId("scene-subtitle").textContent=place.country||"Selected location";
  byId("status").textContent="定位到 "+place.label;
  placeSearchStatus.textContent="正在转动地球并放大…";
}

placeInput.addEventListener("input",()=>{void updatePlaceSuggestions();});
placeInput.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();void focusSearchedPlace();}});
byId("place-search-button").addEventListener("click",()=>{void focusSearchedPlace();});
void loadPlaceIndex();

let paused = false;
let wallpaperAttached = true;
let timer: number | undefined;
let userActiveUntil = 0;
let occluded = false;

function showKnowledge() {
  if (paused || occluded || Date.now() < userActiveUntil) return;
  const item=scheduler.next();
  globe.setTarget(item.location.latitude,item.location.longitude);
  byId("card-subject").textContent=item.subject.toUpperCase();
  byId("card-title").textContent=item.title;
  byId("card-body").textContent=item.body;
  byId("card-meta").textContent=item.context;
  byId("scene-title").textContent=item.location.label;
  byId("scene-subtitle").textContent=item.tags.join("  ·  ");
  byId("status").textContent=`Now exploring · ${item.subject}`;
  const card=byId("knowledge-card");
  card.classList.remove("visible");
  requestAnimationFrame(()=>card.classList.add("visible"));
  window.clearTimeout(timer);
  timer=window.setTimeout(()=>{
    card.classList.remove("visible");
    byId("scene-title").textContent="A world of knowledge";
    byId("scene-subtitle").textContent="Explore the connections between places, nature and human history.";
    byId("status").textContent="Ready to explore";
    globe.setTarget(0,0);
  },item.durationSeconds*1000);
}

function togglePause() {
  paused=!paused; globe.setRunning(!paused);
  byId("pause").textContent=paused?"Resume rotation":"Pause rotation";
  byId("status").textContent=paused?"Rotation paused":"Ready to explore";
}

async function toggleWallpaper() {
  try {
    if (wallpaperAttached) {
      await detach("main");
      wallpaperAttached=false;
      await getCurrentWindow().hide();
      byId("status").textContent="Earth hidden · still running in tray";
    } else {
      await getCurrentWindow().show();
      await attach({windowLabel:"main",forwardMouseInput:true});
      wallpaperAttached=true;
      byId("status").textContent="Earth restored to desktop";
    }
  } catch (error) {
    byId("status").textContent=`Desktop attach failed: ${String(error)}`;
  }
}

document.querySelectorAll<HTMLInputElement>("[data-map-layer]").forEach(control => {
  control.addEventListener("change", () => {
    const id = control.dataset.mapLayer as MapLayerId;
    globe.setMapLayerVisible(id, control.checked);
  });
});
byId("discover").addEventListener("click",showKnowledge);
byId("pause").addEventListener("click",togglePause);
byId("minimize").addEventListener("click",()=>{void getCurrentWindow().minimize();});
byId("close").addEventListener("click",()=>{void toggleWallpaper();});
byId("globe-host").addEventListener("pointerdown",()=>{userActiveUntil=Date.now()+45_000;});
byId("globe-host").addEventListener("wheel",()=>{userActiveUntil=Date.now()+45_000;},{passive:true});

void listen("tray://toggle-wallpaper",()=>{void toggleWallpaper();});
void listen("tray://pause",togglePause);
void listen("tray://next",showKnowledge);
void listen("tray://settings",()=>{byId("status").textContent="Settings panel is planned";});

void (async()=>{
  try {
    const caps=await capabilities();
    if(!caps.attach) byId("status").textContent="Wallpaper layer unavailable on this desktop";
    if(caps.occlusion) {
      await startOcclusionMonitor();
      await onOcclusionChanged(({occluded:covered})=>{
        occluded=covered;
        globe.setRunning(!paused && !covered);
        if(covered) byId("knowledge-card").classList.remove("visible");
      });
    }
    if(caps.interactive) await setInteractive(true,"main");
  } catch(error) {
    byId("status").textContent=`Desktop integration unavailable: ${String(error)}`;
  }
})();

const autoTimer=window.setInterval(showKnowledge,90_000);
window.addEventListener("beforeunload",()=>{window.clearInterval(autoTimer);window.clearTimeout(timer);globe.dispose();});
