import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, normalizeSettings, saveSettings, SETTINGS_STORAGE_KEY } from "./settings";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    values
  };
}
afterEach(() => vi.unstubAllGlobals());

describe("settings persistence", () => {
  it("uses safe defaults for malformed values", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("not settings")).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings([])).toEqual(DEFAULT_SETTINGS);
  });
  it("clamps numbers and migrates legacy layer toggles", () => {
    expect(normalizeSettings({
      automaticKnowledge: false, intervalMinutes: 999, presentationSeconds: 2,
      reducedMotion: true, launchAtLogin: false,
      mapLayers: { coastline: false, rivers: true, "admin1-boundaries": "yes" }
    })).toMatchObject({
      intervalMinutes: 180, presentationSeconds: 10,
      mapLayers: { coastlines: false, water: true, boundaries: true }
    });
  });
  it("migrates v4 projection settings into the spherical-only v5 schema", () => {
    const storage = memoryStorage({
      "love-of-humanity.settings.v4": JSON.stringify({
        automaticKnowledge: false, intervalMinutes: 9, presentationSeconds: 28,
        mapProjection: "mercator", mapLayers: { rivers: true, lakes: false }
      })
    });
    vi.stubGlobal("localStorage", storage);
    const migrated = loadSettings();
    expect(migrated).toMatchObject({
      automaticKnowledge: false, intervalMinutes: 9, presentationSeconds: 28,
      mapLayers: { water: true }
    });
    expect("mapProjection" in migrated).toBe(false);
    expect(storage.values.has("love-of-humanity.settings.v4")).toBe(false);
    expect(storage.values.has(SETTINGS_STORAGE_KEY)).toBe(true);
  });
  it("migrates v3 preferences without losing user choices", () => {
    const storage = memoryStorage({
      "love-of-humanity.settings.v3": JSON.stringify({
        automaticKnowledge: false, intervalMinutes: 7, presentationSeconds: 31,
        reducedMotion: true, mapProjection: "equal-earth"
      })
    });
    vi.stubGlobal("localStorage", storage);
    expect(loadSettings()).toMatchObject({
      automaticKnowledge: false, intervalMinutes: 7, presentationSeconds: 31,
      reducedMotion: true, launchAtLogin: false,
      mapLayers: { coastlines: true, water: true }
    });
    expect(storage.values.has("love-of-humanity.settings.v3")).toBe(false);
    expect(JSON.parse(storage.values.get(SETTINGS_STORAGE_KEY) ?? "null")).toMatchObject({ intervalMinutes: 7 });
  });
  it("migrates v1 preferences and defaults newly introduced map options", () => {
    const storage = memoryStorage({ "love-of-humanity.settings.v1": JSON.stringify({ automaticKnowledge: false, intervalMinutes: 5 }) });
    vi.stubGlobal("localStorage", storage);
    expect(loadSettings().mapLayers.coastlines).toBe(true);
  });
  it("persists only normalized values", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const saved = saveSettings({ ...DEFAULT_SETTINGS, intervalMinutes: -20 });
    expect(saved.intervalMinutes).toBe(1);
    expect(JSON.parse(storage.values.get(SETTINGS_STORAGE_KEY) ?? "null")).toEqual(saved);
  });
});
