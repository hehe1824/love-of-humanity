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
  it("clamps numbers and validates projection and layer toggles", () => {
    expect(normalizeSettings({
      automaticKnowledge: false, intervalMinutes: 999, presentationSeconds: 2,
      reducedMotion: true, launchAtLogin: false, mapProjection: "mercator",
      mapLayers: { coastline: false, rivers: true, "admin1-boundaries": "yes" }
    })).toMatchObject({
      intervalMinutes: 180, presentationSeconds: 10, mapProjection: "mercator",
      mapLayers: { coastline: false, rivers: true, "admin1-boundaries": false }
    });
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
      reducedMotion: true, launchAtLogin: false, mapProjection: "equal-earth",
      mapLayers: { coastline: true, rivers: false }
    });
    expect(storage.values.has("love-of-humanity.settings.v3")).toBe(false);
    expect(JSON.parse(storage.values.get(SETTINGS_STORAGE_KEY) ?? "null")).toMatchObject({ intervalMinutes: 7 });
  });
  it("migrates v1 preferences and defaults newly introduced map options", () => {
    const storage = memoryStorage({ "love-of-humanity.settings.v1": JSON.stringify({ automaticKnowledge: false, intervalMinutes: 5 }) });
    vi.stubGlobal("localStorage", storage);
    expect(loadSettings().mapProjection).toBe("natural-earth");
    expect(loadSettings().mapLayers.coastline).toBe(true);
  });
  it("persists only normalized values", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const saved = saveSettings({ ...DEFAULT_SETTINGS, intervalMinutes: -20 });
    expect(saved.intervalMinutes).toBe(1);
    expect(JSON.parse(storage.values.get(SETTINGS_STORAGE_KEY) ?? "null")).toEqual(saved);
  });
});
