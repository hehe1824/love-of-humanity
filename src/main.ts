import "./style.css";
import { availableMonitors, getCurrentWindow, primaryMonitor } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { disable as disableAutostart, enable as enableAutostart, isEnabled as isAutostartEnabled } from "@tauri-apps/plugin-autostart";
import {
  attach, detach, reset, isAttached, startOcclusionMonitor, onOcclusionChanged, onReattached,
  capabilities
} from "tauri-plugin-wallpaper";
import { GlobeView } from "./globe";
import { loadMapLayerData } from "./map-layers";
import { knowledge } from "./content";
import { validateKnowledge } from "./content-validation";
import { KnowledgeScheduler } from "./scheduler";
import { loadSettings, saveSettings, type AppSettings } from "./settings";

const byId = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Required application element "#${id}" was not found.`);
  return element as T;
};

const DEFAULT_SCENE_TITLE = "A world of knowledge";
const DEFAULT_SCENE_SUBTITLE = "Explore the connections between places, nature and human history.";
let settings: AppSettings = loadSettings();
const globe = new GlobeView(byId<HTMLDivElement>("globe-host"), settings.reducedMotion);
for (const [name, visible] of Object.entries(settings.mapLayers) as [keyof AppSettings["mapLayers"], boolean][]) {
  void globe.setLayerVisible(name, visible).catch(() => {
    // A missing optional layer is reported in settings when the user requests it.
  });
}
validateKnowledge(knowledge);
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
let placeIndexReady:Promise<void>=Promise.resolve();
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
    for(const token of term.split(/[^\p{L}\p{N}_]+/u)){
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
      const terms=place.kind==="geonames"?[place.name,...place.aliases]:[place.label,place.name,...place.aliases];
      place.searchText=[place.label,...terms].map(normalizePlaceQuery).filter(Boolean).join("\\u0000");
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
    loadMapLayerData("settlements.geojson"),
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
  placeSearchStatus.textContent=geoNamesManifest
    ?"离线基础索引："+places.length.toLocaleString()+" 个地点；GeoNames 将按查询分片加载"
    :"离线基础索引："+places.length.toLocaleString()+" 个地点；GeoNames 索引不可用";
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
  await placeIndexReady;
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
  await placeIndexReady;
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
placeIndexReady=loadPlaceIndex();


let paused = false;
let wallpaperAttached = false;
let integrationReady = false;
let wallpaperCapabilityAvailable = false;
let wallpaperToggleInFlight = false;
let iconLayoutQueue: Promise<unknown> = Promise.resolve();
let iconRecoveryInitialized = false;
let presentationTimer: number | undefined;
let presentationFrame: number | undefined;
let userActiveUntil = 0;
let occluded = false;
let autoTimer: number | undefined;

function clearKnowledgePresentation(status = paused ? "Presentation paused" : "Ready to explore") {
  window.clearTimeout(presentationTimer);
  presentationTimer = undefined;
  if (presentationFrame !== undefined) {
    cancelAnimationFrame(presentationFrame);
    presentationFrame = undefined;
  }

  const card = byId<HTMLDivElement>("knowledge-card");
  card.classList.remove("visible");
  byId("card-subject").textContent = "DISCOVER";
  byId("card-title").textContent = "The Earth is full of stories.";
  byId("card-body").textContent = "Let a place become the beginning of an idea.";
  byId("card-meta").textContent = "LOVE OF HUMANITY";
  byId("card-source").textContent = "";
  byId("scene-title").textContent = DEFAULT_SCENE_TITLE;
  byId("scene-subtitle").textContent = DEFAULT_SCENE_SUBTITLE;
  byId("status").textContent = status;
  globe.resetView();
}

function showKnowledge(source: "automatic" | "manual" = "manual") {
  if (!integrationReady || occluded || !wallpaperAttached) return;
  if (source === "automatic" && (paused || Date.now() < userActiveUntil)) return;
  if (source === "manual") userActiveUntil = Date.now() + 45_000;

  const item = scheduler.next();
  window.clearTimeout(presentationTimer);
  globe.resetView();
  if (item.location) {
    globe.setTarget(item.location.latitude, item.location.longitude);
    byId("scene-title").textContent = item.location.label;
  } else {
    byId("scene-title").textContent = DEFAULT_SCENE_TITLE;
  }
  byId("card-subject").textContent = item.subject.toUpperCase();
  byId("card-title").textContent = item.title;
  byId("card-body").textContent = item.body;
  byId("card-meta").textContent = item.context;
  byId("card-source").textContent = item.source ? `课程框架：${item.source} · 教材页码待核` : "参考资料待核";
  byId("scene-subtitle").textContent = item.tags.join("  ·  ");
  byId("status").textContent = `Now exploring · ${item.subject}`;

  const card = byId<HTMLDivElement>("knowledge-card");
  card.classList.remove("visible");
  if (presentationFrame !== undefined) cancelAnimationFrame(presentationFrame);
  presentationFrame = requestAnimationFrame(() => {
    presentationFrame = undefined;
    if (!occluded && wallpaperAttached) card.classList.add("visible");
  });
  presentationTimer = window.setTimeout(() => clearKnowledgePresentation(), settings.presentationSeconds * 1000);
}

function scheduleAutomaticKnowledge() {
  window.clearInterval(autoTimer);
  autoTimer = undefined;
  if (!settings.automaticKnowledge) return;
  autoTimer = window.setInterval(() => showKnowledge("automatic"), settings.intervalMinutes * 60_000);
}


function globeExclusionRect() {
  const bounds = byId<HTMLElement>("globe-host").getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  const side = Math.round(Math.min(bounds.width, bounds.height) * 1.08 * scale);
  const centerX = (window.screenX + bounds.left + bounds.width / 2) * scale;
  const centerY = (window.screenY + bounds.top + bounds.height / 2) * scale;
  return { x: Math.round(centerX - side / 2), y: Math.round(centerY - side / 2), width: side, height: side };
}

function serializeIconLayout<T>(operation: () => Promise<T>): Promise<T> {
  const result = iconLayoutQueue.then(operation, operation);
  iconLayoutQueue = result.then(() => undefined, () => undefined);
  return result;
}

function applyIconExclusion() {
  return serializeIconLayout(() =>
    invoke<{ moved: number; message: string }>("enable_icon_exclusion", { rect: globeExclusionRect() })
  );
}

function restoreIconLayout() {
  return serializeIconLayout(() =>
    invoke<{ restored: number; skipped: number; pending: number; message: string }>("restore_icon_layout")
  );
}

function openSettings() {
  const panel = byId<HTMLElement>("settings-panel");
  byId<HTMLInputElement>("setting-auto").checked = settings.automaticKnowledge;
  byId<HTMLInputElement>("setting-interval").value = String(settings.intervalMinutes);
  byId<HTMLInputElement>("setting-duration").value = String(settings.presentationSeconds);
  byId<HTMLInputElement>("layer-water").checked = settings.mapLayers.water;
  byId<HTMLInputElement>("layer-coastlines").checked = settings.mapLayers.coastlines;
  byId<HTMLInputElement>("layer-boundaries").checked = settings.mapLayers.boundaries;
  byId<HTMLInputElement>("layer-roads").checked = settings.mapLayers.roads;
  byId<HTMLInputElement>("layer-railways").checked = settings.mapLayers.railways;
  byId<HTMLInputElement>("layer-settlements").checked = settings.mapLayers.settlements;
  byId<HTMLInputElement>("setting-motion").checked = settings.reducedMotion;
  byId<HTMLInputElement>("setting-autostart").checked = settings.launchAtLogin;
  byId<HTMLInputElement>("setting-icon-exclusion").checked = settings.desktopIconExclusion;
  void isAutostartEnabled().then(enabled => { byId<HTMLInputElement>("setting-autostart").checked = enabled; }).catch(() => { /* Keep the persisted preference if the OS query is unavailable. */ });
  panel.classList.add("open");
  panel.setAttribute("aria-hidden", "false");
}

function closeSettings() {
  const panel = byId<HTMLElement>("settings-panel");
  panel.classList.remove("open");
  panel.setAttribute("aria-hidden", "true");
}

async function persistSettings() {
  let operationMessage: string | undefined;
  const next: AppSettings = {
    automaticKnowledge: byId<HTMLInputElement>("setting-auto").checked,
    intervalMinutes: Number(byId<HTMLInputElement>("setting-interval").value),
    presentationSeconds: Number(byId<HTMLInputElement>("setting-duration").value),
    reducedMotion: byId<HTMLInputElement>("setting-motion").checked,
    launchAtLogin: byId<HTMLInputElement>("setting-autostart").checked,
    desktopIconExclusion: byId<HTMLInputElement>("setting-icon-exclusion").checked,
    mapLayers: {
      water: byId<HTMLInputElement>("layer-water").checked,
      coastlines: byId<HTMLInputElement>("layer-coastlines").checked,
      boundaries: byId<HTMLInputElement>("layer-boundaries").checked,
      roads: byId<HTMLInputElement>("layer-roads").checked,
      railways: byId<HTMLInputElement>("layer-railways").checked,
      settlements: byId<HTMLInputElement>("layer-settlements").checked
    }
  };
  try {
    if (next.launchAtLogin) await enableAutostart();
    else await disableAutostart();
    const exclusionWasEnabled = settings.desktopIconExclusion;
    settings = saveSettings(next);
    if (next.desktopIconExclusion && !exclusionWasEnabled) {
      try {
        const recovery = await restoreIconLayout();
        if(recovery.pending>0){
          operationMessage = recovery.message + " Exclusion will not be reapplied until recovery completes.";
        }else{
          const report = await applyIconExclusion();
          operationMessage = report.message;
        }
      } catch (error) {
        settings = saveSettings({ ...settings, desktopIconExclusion: false });
        byId<HTMLInputElement>("setting-icon-exclusion").checked = false;
        byId("settings-status").textContent = `Desktop icon exclusion was not enabled: ${String(error)}`;
        return;
      }
    } else if (!next.desktopIconExclusion && exclusionWasEnabled) {
      try {
        const report = await restoreIconLayout();
        operationMessage = report.message;
      }
      catch (error) {
        byId("settings-status").textContent = `Could not restore desktop icons: ${String(error)}`;
        return;
      }
    }
  } catch (error) {
    byId("settings-status").textContent = `Could not update startup preference: ${String(error)}`;
    return;
  }
  globe.setReducedMotion(settings.reducedMotion);
  const layerResults = await Promise.all((Object.entries(settings.mapLayers) as [keyof AppSettings["mapLayers"], boolean][]).map(async ([name, visible]) => {
    try {
      await globe.setLayerVisible(name, visible);
      return visible ? null : null;
    } catch {
      return name;
    }
  }));
  const unavailableLayers = layerResults.filter((name): name is keyof AppSettings["mapLayers"] => name !== null);
  scheduleAutomaticKnowledge();
  byId("settings-status").textContent = unavailableLayers.length
    ? `Saved · unavailable: ${unavailableLayers.join(", ")}`
    : operationMessage || "Saved";
  window.setTimeout(() => { byId("settings-status").textContent = ""; }, 2200);
}

function togglePause() {
  paused = !paused;
  globe.setRunning(!paused && !occluded);
  byId("pause").textContent = paused ? "Resume presentation" : "Pause presentation";
  if (paused) clearKnowledgePresentation("Presentation paused");
  else if (occluded) byId("status").textContent = "Desktop covered · presentation suspended";
  else if (!wallpaperAttached) byId("status").textContent = "Earth hidden · still running in tray";
  else byId("status").textContent = "Ready to explore";
}

async function toggleWallpaper() {
  if (wallpaperToggleInFlight || !integrationReady || !wallpaperCapabilityAvailable) return;
  wallpaperToggleInFlight = true;
  try {
    const actuallyAttached = await isAttached("main");
    wallpaperAttached = actuallyAttached;
    if (actuallyAttached) {
      try { await restoreIconLayout(); } catch (error) { byId("status").textContent = `Icon restoration needs attention: ${String(error)}`; }
      await detach("main");
      wallpaperAttached = false;
      globe.setRunning(false);
      clearKnowledgePresentation("Earth hidden · still running in tray");
      let hideFailed = false;
      let hideError: unknown;
      try { await getCurrentWindow().hide(); } catch (error) { hideFailed = true; hideError = error; }
      try { await reset(); } catch (resetError) {
        byId("status").textContent = `Earth hidden · desktop repaint failed: ${String(resetError)}`;
      }
      if (hideFailed) byId("status").textContent = `Earth detached; window hide failed: ${String(hideError)}`;
    } else {
      const primary = await primaryMonitor();
      const monitors = await availableMonitors();
      const monitorName = primary?.name ?? null;
      if (!monitorName || !monitors.some(monitor => monitor.name === monitorName)) {
        throw new Error("Primary monitor is unavailable; wallpaper was not restored.");
      }
      await attach({ windowLabel: "main", monitor: monitorName, forwardMouseInput: true, forwardKeyboardInput: false });
      wallpaperAttached = await isAttached("main");
      if (!wallpaperAttached) throw new Error("Wallpaper attach returned without an attached window.");
      await getCurrentWindow().show();
      if (settings.desktopIconExclusion) {
        try { await applyIconExclusion(); }
        catch (error) { byId("status").textContent = `Globe restored, but icon exclusion could not be reapplied: ${String(error)}`; }
      }
      userActiveUntil = Date.now() + 45_000;
      globe.setRunning(!paused && !occluded);
      clearKnowledgePresentation(paused ? "Presentation paused" : "Earth restored to desktop");
    }
  } catch (error) {
    try { wallpaperAttached = await isAttached("main"); } catch { wallpaperAttached = false; }
    byId("status").textContent = `Desktop visibility change failed: ${String(error)}`;
  } finally {
    wallpaperToggleInFlight = false;
  }
}

byId("discover").addEventListener("click", () => showKnowledge("manual"));
byId("pause").addEventListener("click", togglePause);
byId("minimize").addEventListener("click", () => { void getCurrentWindow().minimize(); });
byId("close").addEventListener("click", () => { void toggleWallpaper(); });
byId("globe-host").addEventListener("pointerdown", () => { userActiveUntil = Date.now() + 45_000; });
byId("globe-host").addEventListener("pointermove", () => { userActiveUntil = Date.now() + 45_000; });
byId("globe-host").addEventListener("wheel", () => { userActiveUntil = Date.now() + 45_000; }, { passive: true });

void listen("tray://toggle-wallpaper", () => { void toggleWallpaper(); });
void listen("tray://pause", togglePause);
void listen("tray://next", () => showKnowledge("manual"));
void listen("tray://immersive", () => document.body.classList.toggle("immersive-mode"));
void listen("tray://settings", openSettings);

void (async () => {
  try {
    await onReattached(async ({ windowLabel }) => {
      if (windowLabel !== "main") return;
      // Explorer recovery can race a manual attach/detach transaction. Wait
      // for that transaction to settle, then trust the plugin's actual state
      // instead of allowing a stale event to resurrect a hidden wallpaper.
      for(let attempt=0;wallpaperToggleInFlight&&attempt<40;attempt++){
        await new Promise<void>(resolve=>window.setTimeout(resolve,25));
      }
      if(wallpaperToggleInFlight)return;
      const attached=await isAttached("main").catch(()=>false);
      if(!attached)return;
      wallpaperAttached = true;
      integrationReady = true;
      userActiveUntil = Date.now() + 45_000;
      globe.setRunning(!paused && !occluded);
      clearKnowledgePresentation(paused ? "Presentation paused" : occluded ? "Desktop covered · presentation suspended" : "Desktop restored");

      // Explorer/WorkerW can be rebuilt while the process remains alive. Try
      // to recover the previous transaction before creating a new one. If the
      // desktop view or grid changed, fail closed and leave the journal intact.
      if (iconRecoveryInitialized) {
        // A previous disable attempt may have left blocked entries in the
        // journal. Retry recovery after every Explorer rebuild even when the
        // preference is now off; only reapply exclusion when it remains on.
        void restoreIconLayout()
          .then(report => {
            if(report.pending>0){
              byId("status").textContent = "Desktop icon recovery pending: " + report.message;
              return;
            }
            return settings.desktopIconExclusion ? applyIconExclusion() : undefined;
          })
          .catch(error => {
            if(settings.desktopIconExclusion){
              settings = saveSettings({ ...settings, desktopIconExclusion: false });
              byId<HTMLInputElement>("setting-icon-exclusion").checked = false;
            }
            byId("status").textContent = `Desktop icon recovery remains pending: ${String(error)}`;
          });
      }
    });
    const caps = await capabilities();
    if (!caps.attach) {
      wallpaperAttached = false;
      integrationReady = true;
      byId("status").textContent = "Wallpaper layer unavailable on this desktop";
      return;
    }
    wallpaperCapabilityAvailable = true;
    wallpaperAttached = await isAttached("main");
    integrationReady = true;
    // Recover a previous transaction first (e.g. after a forced process exit),
    // then reapply the user's opt-in preference against the current globe bounds.
    try {
      const recovery = await restoreIconLayout();
      if(recovery.pending>0){
        byId("status").textContent = "Desktop icon recovery pending: " + recovery.message;
      }else if (wallpaperAttached && settings.desktopIconExclusion) {
        await applyIconExclusion();
      }
    } catch (error) {
      settings = saveSettings({ ...settings, desktopIconExclusion: false });
      byId<HTMLInputElement>("setting-icon-exclusion").checked = false;
      byId("status").textContent = `Icon layout recovery needs attention: ${String(error)}`;
    }
    iconRecoveryInitialized = true;
    if (!wallpaperAttached) byId("status").textContent = "Wallpaper layer did not attach; use the tray to retry";
    if (caps.occlusion) {
      await startOcclusionMonitor();
      await onOcclusionChanged(({ occluded: covered }) => {
        occluded = covered;
        globe.setRunning(!paused && !covered);
        if (covered) clearKnowledgePresentation("Desktop covered · presentation suspended");
        else if (!paused && wallpaperAttached) byId("status").textContent = "Ready to explore";
      });
    }
  } catch (error) {
    wallpaperAttached = false;
    wallpaperCapabilityAvailable = false;
    integrationReady = false;
    globe.setRunning(false);
    clearKnowledgePresentation(`Desktop integration unavailable: ${String(error)}`);
  }
})();

byId("settings-save").addEventListener("click", persistSettings);
byId("settings-close").addEventListener("click", closeSettings);
byId("restore-icons").addEventListener("click", () => {
  void restoreIconLayout().then(report => {
    settings = saveSettings({ ...settings, desktopIconExclusion: false });
    byId<HTMLInputElement>("setting-icon-exclusion").checked = false;
    byId("settings-status").textContent = report.message;
  }).catch(error => { byId("settings-status").textContent = `Restore failed: ${String(error)}`; });
});
window.addEventListener("keydown", event => { if (event.key === "Escape") closeSettings(); });
scheduleAutomaticKnowledge();
window.addEventListener("beforeunload", () => {
  window.clearInterval(autoTimer);
  window.clearTimeout(presentationTimer);
  if (presentationFrame !== undefined) cancelAnimationFrame(presentationFrame);
  globe.dispose();
});
