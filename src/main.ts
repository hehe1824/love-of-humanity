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
interface SearchPlace { label:string; name:string; country:string; latitude:number; longitude:number; aliases:string[]; category?:string; kind:"city"|"attraction"|"geonames"; searchText?:string; }
let searchablePlaces:SearchPlace[]=[];
let searchBuckets=new Map<string,SearchPlace[]>();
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

async function loadPlaceIndex() {
  const loadJson=async(path:string)=>{
    const response=await fetch(path);
    if(!response.ok)throw new Error(`Index unavailable: ${response.status} ${path}`);
    return response.json();
  };
  try {
    const loadGeoNames=async()=>{
      const response=await fetch("/data/map/geonames-index.json.gz");
      if(!response.ok)throw new Error("GeoNames index unavailable: "+response.status);
      if(typeof DecompressionStream==="undefined")throw new Error("This WebView does not support gzip decompression");
      const stream=response.body?.pipeThrough(new DecompressionStream("gzip"));
      if(!stream)throw new Error("GeoNames index stream unavailable");
      return await new Response(stream).json() as {features?:Array<{id:number;n:string;a?:string[];c?:string;lat:number;lon:number;fc:string;ft:string}>};
    };
    const [settlementResult,attractionResult,geoNamesResult]=await Promise.allSettled([
      loadJson("/data/map/layers/settlements.geojson"),
      loadJson("/data/map/attractions.json"),
      loadGeoNames()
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
        places.push({name,country,latitude,longitude,label:country?`${name} — ${country}`:name,aliases:[],kind:"city"});
      }
    }
    if(attractionResult.status==="fulfilled"){
      const data=attractionResult.value as {features?:Array<{name?:unknown;name_en?:unknown;aliases?:unknown;country?:unknown;country_en?:unknown;latitude?:unknown;longitude?:unknown}>};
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
        places.push({name:english||name,country,latitude,longitude,label:`景点 · ${name}${country?` — ${country}`:""}`,aliases:[name,...(english?[english]:[]),...aliases,...contextualAliases],category,kind:"attraction"});
      }
    }
    if(geoNamesResult.status==="fulfilled"){
      for(const item of geoNamesResult.value.features??[]){
        if(!item.n||!Number.isFinite(item.lat)||!Number.isFinite(item.lon))continue;
        const aliases=Array.isArray(item.a)?item.a:[];
        const country=item.c??"";
        const label=item.n+(country?" — "+country:"");
        places.push({name:item.n,country,latitude:item.lat,longitude:item.lon,label,aliases,category:item.fc+"."+item.ft,kind:"geonames"});
      }
    }
    searchBuckets=new Map<string,SearchPlace[]>();
    for(const place of places){
      const terms=[place.label,place.name,...place.aliases].map(normalizePlaceQuery).filter(Boolean);
      place.searchText=terms.join("\u0000");
      // A place belongs once in each initial-character bucket, even when
      // several aliases begin with the same character.
      const initials=new Set(terms.map(term=>Array.from(term)[0]).filter(Boolean));
      for(const first of initials){
        const bucket=searchBuckets.get(first)??[];
        bucket.push(place);
        searchBuckets.set(first,bucket);
      }
    }
    searchablePlaces=places;
    const attractionCount=places.filter(place=>place.kind==="attraction").length;
    const geoNamesCount=places.filter(place=>place.kind==="geonames").length;
    placeSearchStatus.textContent="离线索引："+places.length.toLocaleString()+" 个地点（GeoNames "+geoNamesCount.toLocaleString()+"，精选景点 "+attractionCount+"）";
    if(settlementResult.status==="rejected"&&attractionResult.status==="rejected"&&geoNamesResult.status==="rejected")throw settlementResult.reason;
  } catch(error) {
    placeSearchStatus.textContent="离线地点索引暂不可用";
    console.warn("Place search index failed to load",error);
  }
}

function normalizePlaceQuery(value:string):string {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/[’‘`]/g,"\u0027").replace(/\s+/g," ");
}

function updatePlaceSuggestions() {
  const query=normalizePlaceQuery(placeInput.value);
  placeSuggestions.replaceChildren();
  if(query.length<2)return;
  const first=Array.from(query)[0];
  const matches=(searchBuckets.get(first)??[]).filter(place=>place.searchText?.includes(query)).slice(0,24);
  for(const place of matches){
    const option=document.createElement("option");option.value=place.label;placeSuggestions.appendChild(option);
  }
  placeSearchStatus.textContent=matches.length?`${matches.length} 个匹配地点`:"未找到匹配地点";
}

function focusSearchedPlace() {
  const query=normalizePlaceQuery(placeInput.value);
  if(!query)return;
  const first=Array.from(query)[0];
  const candidatesInBucket=searchBuckets.get(first)??searchablePlaces;
  const matches=(predicate:(place:SearchPlace)=>boolean)=>candidatesInBucket.filter(predicate);
  const exactLabel=matches(item=>normalizePlaceQuery(item.label)===query);
  const exactName=matches(item=>normalizePlaceQuery(item.name)===query||item.aliases.some(alias=>normalizePlaceQuery(alias)===query));
  const prefix=matches(item=>item.searchText?.split("\u0000").some(term=>term.startsWith(query))??false);
  const partial=matches(item=>item.searchText?.includes(query)??false);
  const candidates=exactLabel.length?exactLabel:exactName.length?exactName:prefix.length?prefix:partial;
  if(!candidates.length){placeSearchStatus.textContent="没有找到该地点；可尝试中文名、英文名或别名";return;}
  const unique=candidates.filter((place,index,array)=>array.findIndex(other=>
    other.kind===place.kind && other.name===place.name && other.country===place.country &&
    other.latitude===place.latitude && other.longitude===place.longitude
  )===index);
  if(unique.length>1){
    updatePlaceSuggestions();
    placeSearchStatus.textContent=`找到 ${unique.length} 个同名或相似地点，请从建议中选择`;
    return;
  }
  const place=unique[0];
  placeInput.value=place.label;
  globe.focusLocation(place.latitude,place.longitude,place.kind==="attraction"?0.72:0.56);
  userActiveUntil=Date.now()+45_000;
  byId("scene-title").textContent=place.kind==="attraction"?place.aliases[0]||place.name:place.name;
  byId("scene-subtitle").textContent=place.country||"Selected location";
  byId("status").textContent=`定位到 ${place.label}`;
  placeSearchStatus.textContent="正在转动地球并放大…";
}

placeInput.addEventListener("input",updatePlaceSuggestions);
placeInput.addEventListener("keydown",event=>{if(event.key==="Enter")focusSearchedPlace();});
byId("place-search-button").addEventListener("click",focusSearchedPlace);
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
