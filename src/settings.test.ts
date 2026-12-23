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
  it("uses defaults for malformed values", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("not settings")).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings([])).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps numeric values and preserves valid booleans", () => {
    expect(normalizeSettings({
      automaticKnowledge: false, intervalMinutes: 999, presentationSeconds: 2,
      reducedMotion: true, launchAtLogin: false, mapProjection: "mercator"
    })).toEqual({
      automaticKnowledge: false, intervalMinutes: 180, presentationSeconds: 10,
      reducedMotion: true, launchAtLogin: false, mapProjection: "mercator"
    });
  });

  it("migrates v2 preferences without losing user choices", () => {
    const storage = memoryStorage({
      "love-of-humanity.settings.v2": JSON.stringify({
        automaticKnowledge: false, intervalMinutes: 7, presentationSeconds: 31,
        reducedMotion: true, mapProjection: "equal-earth"
      })
    });
    vi.stubGlobal("localStorage", storage);
    expect(loadSettings()).toEqual({
      automaticKnowledge: false, intervalMinutes: 7, presentationSeconds: 31,
      reducedMotion: true, launchAtLogin: false, mapProjection: "equal-earth"
    });
    expect(storage.values.has("love-of-humanity.settings.v2")).toBe(false);
    expect(JSON.parse(storage.values.get(SETTINGS_STORAGE_KEY) ?? "null")).toMatchObject({ intervalMinutes: 7 });
  });

  it("migrates v1 preferences and defaults newly introduced projection", () => {
    const storage = memoryStorage({
      "love-of-humanity.settings.v1": JSON.stringify({ automaticKnowledge: false, intervalMinutes: 5 })
    });
    vi.stubGlobal("localStorage", storage);
    expect(loadSettings().mapProjection).toBe("natural-earth");
  });

  it("persists only normalized values", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const saved = saveSettings({ ...DEFAULT_SETTINGS, intervalMinutes: -20 });
    expect(saved.intervalMinutes).toBe(1);
    expect(JSON.parse(storage.values.get(SETTINGS_STORAGE_KEY) ?? "null")).toEqual(saved);
  });
});
