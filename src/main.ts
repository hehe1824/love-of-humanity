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
import { searchMap } from "./map-search";

const byId = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
const globe = new GlobeView(byId<HTMLDivElement>("globe-host"));
const scheduler = new KnowledgeScheduler(knowledge);
let paused = false;
let wallpaperAttached = true;
let timer: number | undefined;
let userActiveUntil = 0;
let occluded = false;
let displayGeneration = 0;

async function showKnowledge() {
  if (paused || occluded || Date.now() < userActiveUntil) return;
  const generation = ++displayGeneration;
  window.clearTimeout(timer);
  const card = byId("knowledge-card");
  card.classList.remove("visible");

  const item=scheduler.next();
  // Every located knowledge item gets a camera sequence. Subject and geometry
  // select its rhythm and framing; no location is invented for abstract topics.
  const mapResult = item.mapQuery ? searchMap(item.mapQuery) : null;
  const geometryTypes = new Set(mapResult?.features.map(feature => feature.geometry.type) ?? []);
  const hasArea = geometryTypes.has("Polygon") || geometryTypes.has("MultiPolygon");
  const hasRoute = geometryTypes.has("LineString") || geometryTypes.has("MultiLineString");
  const hasManyPoints = geometryTypes.has("MultiPoint");
  const choreography = {
    distance: item.subject === "地理"
      ? (hasArea ? 2.82 : hasRoute ? 3.02 : 3.22)
      : item.subject === "历史"
        ? (hasRoute || hasManyPoints ? 3.02 : 3.28)
        : item.subject === "语文"
          ? (item.placeRelation === "行旅路线" || hasRoute ? 3.24 : 3.48)
          : (hasArea ? 3.02 : 3.3),
    rotationSpeed: item.subject === "地理" ? 1.45 : item.subject === "历史" ? 1.12 : item.subject === "语文" ? 0.92 : 1.2,
    cameraSpeed: item.subject === "地理" ? 2.55 : item.subject === "历史" ? 2.05 : 1.75,
    revealDuration: item.subject === "地理" ? 900 : item.subject === "历史" ? 1050 : item.subject === "语文" ? 1250 : 1000
  };
  const focus = mapResult?.focus ?? (item.location
    ? [item.location.longitude, item.location.latitude] as [number, number]
    : null);

  if (mapResult) globe.setMapFeatures(mapResult.features);
  else {
    globe.clearMapFeatures();
    globe.clearMarker();
  }

  if (focus) {
    await globe.focusTo(focus[1], focus[0], choreography);
    if (mapResult) await globe.revealMapFeatures(choreography.revealDuration);
    else globe.setMarker(focus[1], focus[0]);
  } else {
    // Keep abstract concepts global rather than assigning them a false place.
    globe.clearMarker();
    globe.releaseFocus();
  }

  // A newer request may have superseded either camera or overlay animation.
  if (generation !== displayGeneration) return;

  byId("card-subject").textContent=item.subject;
  byId("card-title").textContent=item.title;
  byId("card-body").textContent=item.excerpt ? `“${item.excerpt}”\n\n${item.body}` : item.body;
  const geometryLabels: Record<string, string> = {
    Point: "地点标记",
    MultiPoint: "多地点",
    LineString: "行旅路线",
    MultiLineString: "多段路线",
    Polygon: "地理区域",
    MultiPolygon: "多个区域"
  };
  const geometrySummary = mapResult
    ? [...new Set(mapResult.features.map(feature => geometryLabels[feature.geometry.type] ?? "地图要素"))].join(" / ")
    : "";
  byId("card-meta").textContent=[item.context, ...(geometrySummary ? [`地图已绘制：${geometrySummary}`] : [])].join("  ·  ");
  byId("scene-title").textContent=mapResult?.label ?? item.location?.label ?? "A concept without a fixed location";
  byId("scene-subtitle").textContent=[
    ...(item.placeRelation ? [item.placeRelation] : []),
    ...item.tags,
    ...(mapResult ? [`地理关联 · ${mapResult.label}`, ...mapResult.features.map(feature => feature.description)] : [])
  ].join("  ·  ");
  byId("status").textContent=`Now exploring · ${item.subject}`;
  card.classList.remove("scene-geography", "scene-literature", "scene-history", "scene-concept");
  const sceneClass = item.subject === "地理" ? "scene-geography"
    : item.subject === "语文" ? "scene-literature"
    : item.subject === "历史" ? "scene-history" : "scene-concept";
  card.classList.add(sceneClass);
  requestAnimationFrame(()=>{
    if (generation === displayGeneration) card.classList.add("visible");
  });
  timer=window.setTimeout(()=>{
    if (generation !== displayGeneration) return;
    displayGeneration++;
    card.classList.remove("visible");
    globe.clearMarker();
    globe.clearMapFeatures();
    byId("scene-title").textContent="A world of knowledge";
    byId("scene-subtitle").textContent="Explore the connections between places, nature and human history.";
    byId("status").textContent="Ready to explore";
    globe.releaseFocus();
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
