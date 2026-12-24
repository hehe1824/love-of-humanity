import { describe, expect, it } from "vitest";
import { knowledge } from "./content";
import { validateKnowledge } from "./content-validation";
import { KnowledgeScheduler } from "./scheduler";

describe("knowledge catalogue", () => {
  it("contains valid unique records with optional geographic anchors", () => {
    expect(() => validateKnowledge(knowledge)).not.toThrow();
    expect(new Set(knowledge.map(item => item.id)).size).toBe(knowledge.length);
  });

  it("covers all nine Shanghai high-school subject groups", () => {
    const expected = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "思想政治"];
    for (const subject of expected) {
      expect(knowledge.some(item => item.subject === subject), `missing subject: ${subject}`).toBe(true);
    }
  });

  it("accepts abstract knowledge without a fabricated geographic anchor", () => {
    const abstract = { ...knowledge[0], id: "abstract-item", location: undefined };
    expect(() => validateKnowledge([abstract])).not.toThrow();
  });

  it("rejects duplicate identifiers and invalid coordinates", () => {
    expect(() => validateKnowledge([...knowledge, knowledge[0]])).toThrow(/duplicate id/);
    const invalid = { ...knowledge[0], id: "invalid-coordinate", location: { latitude: 95, longitude: 0, label: "invalid" } };
    expect(() => validateKnowledge([invalid])).toThrow(/latitude/);
  });
});

describe("knowledge scheduler", () => {
  it("does not repeat a recently shown item", () => {
    const scheduler = new KnowledgeScheduler(knowledge);
    const recent = Array.from({ length: 7 }, () => scheduler.next().id);
    expect(new Set(recent).size).toBe(recent.length);
  });
});
