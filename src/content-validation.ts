import type { KnowledgeItem, Subject } from "./types";

const validSubjects: readonly Subject[] = [
  "语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "思想政治"
];

export function validateKnowledge(items: KnowledgeItem[]): void {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Knowledge catalogue is empty or invalid.");
  }

  const ids = new Set<string>();
  const errors: string[] = [];

  for (const [index, item] of items.entries()) {
    const prefix = `knowledge[${index}]`;
    if (!item || typeof item !== "object") {
      errors.push(`${prefix}: record must be an object`);
      continue;
    }

    if (typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) {
      errors.push(`${prefix}: missing or duplicate id`);
    } else {
      ids.add(item.id);
    }
    if (!validSubjects.includes(item.subject)) errors.push(`${prefix}: unsupported subject`);
    if (typeof item.title !== "string" || !item.title.trim()
      || typeof item.body !== "string" || !item.body.trim()
      || typeof item.context !== "string" || !item.context.trim()) {
      errors.push(`${prefix}: title, body and context are required`);
    }

    if (item.location !== undefined && item.location !== null) {
      const location = item.location as unknown as {
        latitude?: unknown; longitude?: unknown; label?: unknown;
      };
      if (typeof location.latitude !== "number" || !Number.isFinite(location.latitude)
        || location.latitude < -90 || location.latitude > 90) {
        errors.push(`${prefix}: latitude outside [-90, 90]`);
      }
      if (typeof location.longitude !== "number" || !Number.isFinite(location.longitude)
        || location.longitude < -180 || location.longitude > 180) {
        errors.push(`${prefix}: longitude outside [-180, 180]`);
      }
      if (typeof location.label !== "string" || !location.label.trim()) {
        errors.push(`${prefix}: geographic location label is required`);
      }
    }

    if (!Number.isInteger(item.durationSeconds) || item.durationSeconds < 10 || item.durationSeconds > 180) {
      errors.push(`${prefix}: durationSeconds outside supported range`);
    }
    if (!Array.isArray(item.tags) || item.tags.length === 0
      || item.tags.some(tag => typeof tag !== "string" || !tag.trim())) {
      errors.push(`${prefix}: at least one valid topic tag is required`);
    }
    if (item.source !== undefined && typeof item.source !== "string") {
      errors.push(`${prefix}: source must be a string when provided`);
    }
  }

  if (errors.length) throw new Error(`Invalid knowledge catalogue:\n${errors.join("\n")}`);
}
