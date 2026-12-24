import type { MapSearchQuery } from "./map-search";

export type Subject =
  | "语文" | "数学" | "英语" | "物理" | "化学"
  | "生物" | "历史" | "地理" | "思想政治";

export interface KnowledgeItem {
  id: string;
  subject: Subject;
  title: string;
  body: string;
  /** Short, curriculum-safe quotation or famous line shown as the card's lead. */
  excerpt?: string;
  /** Explains why this work is linked to the selected map place. */
  placeRelation?: "描写对象" | "创作地" | "传统关联地" | "叙事场景" | "行旅路线";
  /** Human-readable geographic context; omitted for concepts without a meaningful place. */
  location?: { latitude: number; longitude: number; label: string };
  /** Search phrase resolved against the offline map feature index. */
  mapQuery?: MapSearchQuery;
  context: string;
  durationSeconds: number;
  tags: string[];
  /** Curriculum/exam retrieval hints; content remains illustrative until textbook review. */
  examTags?: string[];
  sourceNotes?: string[];
}
