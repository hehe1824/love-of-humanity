import type { MapSearchQuery } from "./map-search";

export type Subject =
  | "语文" | "数学" | "英语" | "物理" | "化学"
  | "生物" | "历史" | "地理" | "思想政治";

export interface KnowledgeItem {
  id: string;
  subject: Subject;
  title: string;
  body: string;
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
