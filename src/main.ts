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
globe.setProjection(settings.mapProjection);
for (const [name, visible] of Object.entries(settings.mapLayers) as [keyof AppSettings["mapLayers"], boolean][]) {
  if (visible) void globe.setLayerVisible(name, true).catch(() => {
    // A missing optional layer is reported in settings when the user requests it.
  });
}
validateKnowledge(knowledge);
const scheduler = new KnowledgeScheduler(knowledge);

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
    invoke<{ restored: number; skipped: number; message: string }>("restore_icon_layout")
  );
}

function openSettings() {
  const panel = byId<HTMLElement>("settings-panel");
  byId<HTMLInputElement>("setting-auto").checked = settings.automaticKnowledge;
  byId<HTMLInputElement>("setting-interval").value = String(settings.intervalMinutes);
  byId<HTMLInputElement>("setting-duration").value = String(settings.presentationSeconds);
  byId<HTMLSelectElement>("setting-projection").value = settings.mapProjection;
  byId<HTMLInputElement>("layer-coastline").checked = settings.mapLayers.coastline;
  byId<HTMLInputElement>("layer-admin0").checked = settings.mapLayers["admin0-boundaries"];
  byId<HTMLInputElement>("layer-admin1").checked = settings.mapLayers["admin1-boundaries"];
  byId<HTMLInputElement>("layer-rivers").checked = settings.mapLayers.rivers;
  byId<HTMLInputElement>("layer-lakes").checked = settings.mapLayers.lakes;
  byId<HTMLInputElement>("layer-cities").checked = settings.mapLayers["populated-places"];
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
  const next: AppSettings = {
    automaticKnowledge: byId<HTMLInputElement>("setting-auto").checked,
    intervalMinutes: Number(byId<HTMLInputElement>("setting-interval").value),
    presentationSeconds: Number(byId<HTMLInputElement>("setting-duration").value),
    reducedMotion: byId<HTMLInputElement>("setting-motion").checked,
    launchAtLogin: byId<HTMLInputElement>("setting-autostart").checked,
    desktopIconExclusion: byId<HTMLInputElement>("setting-icon-exclusion").checked,
    mapProjection: byId<HTMLSelectElement>("setting-projection").value as AppSettings["mapProjection"],
    mapLayers: {
      coastline: byId<HTMLInputElement>("layer-coastline").checked,
      "admin0-boundaries": byId<HTMLInputElement>("layer-admin0").checked,
      "admin1-boundaries": byId<HTMLInputElement>("layer-admin1").checked,
      rivers: byId<HTMLInputElement>("layer-rivers").checked,
      lakes: byId<HTMLInputElement>("layer-lakes").checked,
      "populated-places": byId<HTMLInputElement>("layer-cities").checked
    }
  };
  try {
    if (next.launchAtLogin) await enableAutostart();
    else await disableAutostart();
    const exclusionWasEnabled = settings.desktopIconExclusion;
    settings = saveSettings(next);
    if (next.desktopIconExclusion && !exclusionWasEnabled) {
      try {
        const report = await applyIconExclusion();
        byId("settings-status").textContent = report.message;
      } catch (error) {
        settings = saveSettings({ ...settings, desktopIconExclusion: false });
        byId<HTMLInputElement>("setting-icon-exclusion").checked = false;
        byId("settings-status").textContent = `Desktop icon exclusion was not enabled: ${String(error)}`;
        return;
      }
    } else if (!next.desktopIconExclusion && exclusionWasEnabled) {
      try { await restoreIconLayout(); }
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
  globe.setProjection(settings.mapProjection);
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
    : "Saved";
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
    await onReattached(({ windowLabel }) => {
      if (windowLabel !== "main") return;
      wallpaperAttached = true;
      integrationReady = true;
      userActiveUntil = Date.now() + 45_000;
      globe.setRunning(!paused && !occluded);
      clearKnowledgePresentation(paused ? "Presentation paused" : occluded ? "Desktop covered · presentation suspended" : "Desktop restored");

      // Explorer/WorkerW can be rebuilt while the process remains alive. Try
      // to recover the previous transaction before creating a new one. If the
      // shell identity or grid changed, fail closed and leave the journal intact.
      if (settings.desktopIconExclusion && iconRecoveryInitialized) {
        void restoreIconLayout()
          .then(() => settings.desktopIconExclusion ? applyIconExclusion() : undefined)
          .catch(error => {
            settings = saveSettings({ ...settings, desktopIconExclusion: false });
            byId<HTMLInputElement>("setting-icon-exclusion").checked = false;
            byId("status").textContent = `Desktop restored; icon exclusion paused for safety: ${String(error)}`;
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
      await restoreIconLayout();
      if (wallpaperAttached && settings.desktopIconExclusion) await applyIconExclusion();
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
