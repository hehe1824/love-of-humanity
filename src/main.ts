import "./style.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { GlobeView } from "./globe";
import { knowledge } from "./content";
import { KnowledgeScheduler } from "./scheduler";

const byId = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
const globe = new GlobeView(byId<HTMLDivElement>("globe-host"));
const scheduler = new KnowledgeScheduler(knowledge);
let paused = false;
let timer: number | undefined;

function showKnowledge() {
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

byId("discover").addEventListener("click",showKnowledge);
byId("pause").addEventListener("click",()=>{
  paused=!paused; globe.setRunning(!paused);
  byId("pause").textContent=paused?"Resume rotation":"Pause rotation";
  byId("status").textContent=paused?"Rotation paused":"Ready to explore";
});
byId("minimize").addEventListener("click",()=>{void getCurrentWindow().minimize();});
byId("close").addEventListener("click",()=>{void getCurrentWindow().close();});

let autoTimer=window.setInterval(()=>{ if(!paused && !document.hidden) showKnowledge(); },90_000);
window.addEventListener("beforeunload",()=>{window.clearInterval(autoTimer);window.clearTimeout(timer);globe.dispose();});
