import type { MapProjectionName } from "./map-engine";
import type { MapLayerId } from "./map-layers";

export interface AppSettings {
  automaticKnowledge: boolean;
  intervalMinutes: number;
  presentationSeconds: number;
  reducedMotion: boolean;
  launchAtLogin: boolean;
  desktopIconExclusion: boolean;
  mapProjection: MapProjectionName;
  mapLayers: Record<MapLayerId, boolean>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  automaticKnowledge: true,
  intervalMinutes: 3,
  presentationSeconds: 24,
  reducedMotion: false,
  launchAtLogin: false,
  desktopIconExclusion: false,
  mapProjection: "natural-earth",
  mapLayers: {
    water: true,
    coastlines: true,
    boundaries: true,
    roads: false,
    railways: false,
    settlements: true
  }
};

export const SETTINGS_STORAGE_KEY = "love-of-humanity.settings.v4";
const LEGACY_STORAGE_KEYS = ["love-of-humanity.settings.v3", "love-of-humanity.settings.v2", "love-of-humanity.settings.v1"] as const;
const projections: MapProjectionName[] = ["natural-earth", "equal-earth", "equirectangular", "mercator"];
const layerNames: MapLayerId[] = ["water", "coastlines", "boundaries", "roads", "railways", "settlements"];

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeSettings(input: unknown): AppSettings {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ...DEFAULT_SETTINGS, mapLayers: { ...DEFAULT_SETTINGS.mapLayers } };
  const value = input as Record<string, unknown>;
  const rawLayers = value.mapLayers && typeof value.mapLayers === "object" ? value.mapLayers as Record<string, unknown> : {};
  const mapLayers = { ...DEFAULT_SETTINGS.mapLayers };
  for (const name of layerNames) {
    if (typeof rawLayers[name] === "boolean") mapLayers[name] = rawLayers[name] as boolean;
  }
  // Migrate the previous split water/boundary controls into the unified
  // water and boundaries layers without discarding other saved preferences.
  if (typeof rawLayers.water !== "boolean" &&
      (typeof rawLayers.rivers === "boolean" || typeof rawLayers.lakes === "boolean")) {
    mapLayers.water = rawLayers.rivers === true || rawLayers.lakes === true;
  }
  if (typeof rawLayers.coastlines !== "boolean" && typeof rawLayers.coastline === "boolean") {
    mapLayers.coastlines = rawLayers.coastline;
  }
  if (typeof rawLayers.boundaries !== "boolean" &&
      (typeof rawLayers["admin0-boundaries"] === "boolean" || typeof rawLayers["admin1-boundaries"] === "boolean")) {
    mapLayers.boundaries = rawLayers["admin0-boundaries"] === true || rawLayers["admin1-boundaries"] === true;
  }
  if (typeof rawLayers.settlements !== "boolean" && typeof rawLayers["populated-places"] === "boolean") {
    mapLayers.settlements = rawLayers["populated-places"];
  }
  return {
    automaticKnowledge: typeof value.automaticKnowledge === "boolean" ? value.automaticKnowledge : DEFAULT_SETTINGS.automaticKnowledge,
    intervalMinutes: clampInteger(value.intervalMinutes, DEFAULT_SETTINGS.intervalMinutes, 1, 180),
    presentationSeconds: clampInteger(value.presentationSeconds, DEFAULT_SETTINGS.presentationSeconds, 10, 90),
    reducedMotion: typeof value.reducedMotion === "boolean" ? value.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    launchAtLogin: typeof value.launchAtLogin === "boolean" ? value.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin,
    desktopIconExclusion: typeof value.desktopIconExclusion === "boolean" ? value.desktopIconExclusion : DEFAULT_SETTINGS.desktopIconExclusion,
    mapProjection: projections.includes(value.mapProjection as MapProjectionName) ? value.mapProjection as MapProjectionName : DEFAULT_SETTINGS.mapProjection,
    mapLayers
  };
}

export function loadSettings(): AppSettings {
  try {
    const current = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (current) return normalizeSettings(JSON.parse(current));
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacy = localStorage.getItem(legacyKey);
      if (!legacy) continue;
      const migrated = normalizeSettings(JSON.parse(legacy));
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(migrated));
        localStorage.removeItem(legacyKey);
      } catch {
        // Storage restrictions must not prevent the app from starting.
      }
      return migrated;
    }
  } catch {
    // Corrupt or unavailable storage falls back to safe defaults.
  }
  return normalizeSettings(DEFAULT_SETTINGS);
}

export function saveSettings(settings: AppSettings): AppSettings {
  const safe = normalizeSettings(settings);
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(safe));
  return safe;
}
