import "./style.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import {
  attach, detach, reset, isAttached, startOcclusionMonitor, onOcclusionChanged, onReattached,
  capabilities
} from "tauri-plugin-wallpaper";
import { GlobeView } from "./globe";
import { knowledge } from "./content";
import { KnowledgeScheduler } from "./scheduler";

const byId = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Required application element "#${id}" was not found.`);
  return element as T;
};

const DEFAULT_SCENE_TITLE = "A world of knowledge";
const DEFAULT_SCENE_SUBTITLE = "Explore the connections between places, nature and human history.";
const globe = new GlobeView(byId<HTMLDivElement>("globe-host"));
const scheduler = new KnowledgeScheduler(knowledge);

let paused = false;
let wallpaperAttached = true;
let presentationTimer: number | undefined;
let presentationFrame: number | undefined;
let userActiveUntil = 0;
let occluded = false;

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
  byId("scene-title").textContent = DEFAULT_SCENE_TITLE;
  byId("scene-subtitle").textContent = DEFAULT_SCENE_SUBTITLE;
  byId("status").textContent = status;

  // A knowledge moment must leave no location, map zoom, or annotation behind.
  globe.resetView();
}

function showKnowledge(source: "automatic" | "manual" = "manual") {
  if (occluded || !wallpaperAttached) return;
  if (source === "automatic" && (paused || Date.now() < userActiveUntil)) return;
  if (source === "manual") userActiveUntil = Date.now() + 45_000;

  const item = scheduler.next();
  window.clearTimeout(presentationTimer);

  // A new topic always starts from the neutral globe, even if the user had zoomed into the map.
  globe.resetView();
  globe.setTarget(item.location.latitude, item.location.longitude);
  byId("card-subject").textContent = item.subject.toUpperCase();
  byId("card-title").textContent = item.title;
  byId("card-body").textContent = item.body;
  byId("card-meta").textContent = item.context;
  byId("scene-title").textContent = item.location.label;
  byId("scene-subtitle").textContent = item.tags.join("  ·  ");
  byId("status").textContent = `Now exploring · ${item.subject}`;

  const card = byId<HTMLDivElement>("knowledge-card");
  card.classList.remove("visible");
  if (presentationFrame !== undefined) cancelAnimationFrame(presentationFrame);
  presentationFrame = requestAnimationFrame(() => {
    presentationFrame = undefined;
    if (!occluded && wallpaperAttached) card.classList.add("visible");
  });

  presentationTimer = window.setTimeout(() => {
    clearKnowledgePresentation();
  }, item.durationSeconds * 1000);
}

function togglePause() {
  paused = !paused;
  globe.setRunning(!paused && !occluded);
  byId("pause").textContent = paused ? "Resume presentation" : "Pause presentation";

  if (paused) {
    clearKnowledgePresentation("Presentation paused");
  } else if (occluded) {
    byId("status").textContent = "Desktop covered · presentation suspended";
  } else if (!wallpaperAttached) {
    byId("status").textContent = "Earth hidden · still running in tray";
  } else {
    byId("status").textContent = "Ready to explore";
  }
}

async function toggleWallpaper() {
  try {
    if (wallpaperAttached) {
      await detach("main");
      wallpaperAttached = false;
      await getCurrentWindow().hide();
      globe.setRunning(false);
      clearKnowledgePresentation("Earth hidden · still running in tray");
      try {
        await reset();
      } catch (resetError) {
        byId("status").textContent = `Earth hidden · desktop repaint failed: ${String(resetError)}`;
      }
    } else {
      await attach({ windowLabel: "main", forwardMouseInput: true });
      wallpaperAttached = true;
      await getCurrentWindow().show();
      userActiveUntil = Date.now() + 45_000;
      globe.setRunning(!paused && !occluded);
      clearKnowledgePresentation(paused ? "Presentation paused" : "Earth restored to desktop");
    }
  } catch (error) {
    byId("status").textContent = `Desktop visibility change failed: ${String(error)}`;
  }
}

byId("discover").addEventListener("click", () => showKnowledge("manual"));
byId("pause").addEventListener("click", togglePause);
byId("minimize").addEventListener("click", () => { void getCurrentWindow().minimize(); });
byId("close").addEventListener("click", () => { void toggleWallpaper(); });
byId("globe-host").addEventListener("pointerdown", () => {
  userActiveUntil = Date.now() + 45_000;
});
byId("globe-host").addEventListener("pointermove", () => {
  userActiveUntil = Date.now() + 45_000;
});
byId("globe-host").addEventListener("wheel", () => {
  userActiveUntil = Date.now() + 45_000;
}, { passive: true });

// Forwarded desktop right-clicks reach WebView2; suppress its browser context menu.
window.addEventListener("contextmenu", event => event.preventDefault());

void listen("tray://toggle-wallpaper", () => { void toggleWallpaper(); });
void listen("tray://pause", togglePause);
void listen("tray://next", () => showKnowledge("manual"));
void listen("tray://settings", () => {
  byId("status").textContent = "Settings panel is not implemented yet";
});

void (async () => {
  try {
    const caps = await capabilities();
    if (!caps.attach) {
      wallpaperAttached = false;
      byId("status").textContent = "Wallpaper layer unavailable on this desktop";
    } else {
      wallpaperAttached = await isAttached("main");
      if (!wallpaperAttached) {
        byId("status").textContent = "Wallpaper layer did not attach; use the tray to retry";
      }
    }

    await onReattached(({ windowLabel }) => {
      if (windowLabel !== "main") return;
      wallpaperAttached = true;
      userActiveUntil = Date.now() + 45_000;
      globe.setRunning(!paused && !occluded);
      clearKnowledgePresentation(
        paused ? "Presentation paused" : occluded ? "Desktop covered · presentation suspended" : "Desktop restored"
      );
    });

    if (caps.occlusion) {
      await startOcclusionMonitor();
      await onOcclusionChanged(({ occluded: covered }) => {
        occluded = covered;
        globe.setRunning(!paused && !covered);

        if (covered) {
          clearKnowledgePresentation("Desktop covered · presentation suspended");
        } else if (!paused && wallpaperAttached) {
          byId("status").textContent = "Ready to explore";
        }
      });
    }

  } catch (error) {
    byId("status").textContent = `Desktop integration unavailable: ${String(error)}`;
  }
})();

const autoTimer = window.setInterval(() => showKnowledge("automatic"), 90_000);
window.addEventListener("beforeunload", () => {
  window.clearInterval(autoTimer);
  window.clearTimeout(presentationTimer);
  if (presentationFrame !== undefined) cancelAnimationFrame(presentationFrame);
  globe.dispose();
});
