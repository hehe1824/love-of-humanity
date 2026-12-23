import type { KnowledgeItem } from "./types";

export function validateKnowledge(items: KnowledgeItem[]): void {
  if (items.length === 0) throw new Error("Knowledge catalogue is empty.");
  const ids = new Set<string>();
  const errors: string[] = [];
  for (const [index, item] of items.entries()) {
    const prefix = `knowledge[${index}]`;
    if (!item.id.trim() || ids.has(item.id)) errors.push(`${prefix}: missing or duplicate id "${item.id}"`);
    ids.add(item.id);
    if (!item.title.trim() || !item.body.trim() || !item.context.trim()) errors.push(`${prefix}: title, body and context are required`);
    if (item.location) {
      if (!Number.isFinite(item.location.latitude) || item.location.latitude < -90 || item.location.latitude > 90) errors.push(`${prefix}: latitude outside [-90, 90]`);
      if (!Number.isFinite(item.location.longitude) || item.location.longitude < -180 || item.location.longitude > 180) errors.push(`${prefix}: longitude outside [-180, 180]`);
      if (!item.location.label.trim()) errors.push(`${prefix}: geographic location label is required`);
    }
    if (!Number.isInteger(item.durationSeconds) || item.durationSeconds < 10 || item.durationSeconds > 180) errors.push(`${prefix}: durationSeconds outside supported range`);
    if (item.tags.length === 0) errors.push(`${prefix}: at least one topic tag is required`);
  }
  if (errors.length) throw new Error(`Invalid knowledge catalogue:\n${errors.join("\n")}`);
}
