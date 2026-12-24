export type Subject =
  | "语文" | "数学" | "英语" | "物理" | "化学"
  | "生物" | "历史" | "地理" | "思想政治";

export interface KnowledgeItem {
  id: string;
  subject: Subject;
  title: string;
  body: string;
  location?: { latitude: number; longitude: number; label: string };
  context: string;
  durationSeconds: number;
  tags: string[];
  source?: string;
}