import type { KnowledgeItem, Subject } from "./types";

const subjects: Subject[] = ["语文","数学","英语","物理","化学","生物","历史","地理","思想政治"];

export class KnowledgeScheduler {
  private recent: string[] = [];
  private subjectCounts = new Map<Subject, number>();
  private lastId = "";
  constructor(private readonly items: KnowledgeItem[]) {}

  next(): KnowledgeItem {
    const candidates = this.items.filter(item => item.id !== this.lastId);
    const scored = candidates.map(item => {
      const recentPenalty = this.recent.includes(item.id) ? 100 : 0;
      const count = this.subjectCounts.get(item.subject) ?? 0;
      const subjectPenalty = count * 3;
      const underrepresentedBonus = (subjects.length - (this.subjectCounts.get(item.subject) ?? 0)) * 0.35;
      return { item, score: Math.random() * 5 + recentPenalty + subjectPenalty - underrepresentedBonus };
    }).sort((a,b) => a.score - b.score);
    const selected = scored[0]?.item ?? this.items[0];
    this.lastId = selected.id;
    this.recent.push(selected.id);
    if (this.recent.length > Math.max(4, Math.floor(this.items.length * 0.35))) this.recent.shift();
    this.subjectCounts.set(selected.subject, (this.subjectCounts.get(selected.subject) ?? 0) + 1);
    for (const [subject,count] of this.subjectCounts) if (count > 4) this.subjectCounts.set(subject, count - 1);
    return selected;
  }
}