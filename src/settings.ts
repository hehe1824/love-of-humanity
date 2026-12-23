export interface AppSettings {
  automaticKnowledge: boolean;
  intervalMinutes: number;
  presentationSeconds: number;
  reducedMotion: boolean;
  launchAtLogin: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  automaticKnowledge: true,
  intervalMinutes: 3,
  presentationSeconds: 24,
  reducedMotion: false,
  launchAtLogin: false
};

const STORAGE_KEY = "love-of-humanity.settings.v1";

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_SETTINGS };
    const value = parsed as Record<string, unknown>;
    return {
      automaticKnowledge: typeof value.automaticKnowledge === "boolean" ? value.automaticKnowledge : DEFAULT_SETTINGS.automaticKnowledge,
      intervalMinutes: clampInteger(value.intervalMinutes, DEFAULT_SETTINGS.intervalMinutes, 1, 180),
      presentationSeconds: clampInteger(value.presentationSeconds, DEFAULT_SETTINGS.presentationSeconds, 10, 90),
      reducedMotion: typeof value.reducedMotion === "boolean" ? value.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
      launchAtLogin: typeof value.launchAtLogin === "boolean" ? value.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const safe: AppSettings = {
    automaticKnowledge: Boolean(settings.automaticKnowledge),
    intervalMinutes: clampInteger(settings.intervalMinutes, DEFAULT_SETTINGS.intervalMinutes, 1, 180),
    presentationSeconds: clampInteger(settings.presentationSeconds, DEFAULT_SETTINGS.presentationSeconds, 10, 90),
    reducedMotion: Boolean(settings.reducedMotion),
    launchAtLogin: Boolean(settings.launchAtLogin)
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
  return safe;
}
