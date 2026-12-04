/** A unit of the daily unlock schedule: the TOC entry a reader would call a "chapter". */
export interface Chapter {
  label: string;
  /** Spine index where the chapter starts; it runs until the next chapter starts. */
  spine: number;
  /** Word count of the chapter, when it has been measured (needed for the "words" unlock mode). */
  words?: number;
}

export type UnlockMode = "chapters" | "words";

export interface UnlockRule {
  mode: UnlockMode;
  /** Chapters per day, or words per day, depending on `mode`. */
  perDay: number;
}

export interface BookPosition {
  cfi: string;
  /** 0–100, estimated from the spine position. */
  pct: number;
  at: number;
}

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  addedAt: number;
  /** Local date (YYYY-MM-DD) on which day 1 of the unlock schedule falls. */
  startedOn: string;
  spineCount: number;
  chapters: Chapter[];
  rule: UnlockRule;
  position?: BookPosition;
}

/** A word the reader marked while reading. */
export interface VocabNote {
  id: string;
  bookId: string;
  /** The text as it appeared in the book. */
  word: string;
  /** Atlas entry the word was linked to, when one exists. */
  atlasId?: string;
  context: string;
  cfi?: string;
  at: number;
}

export const DEFAULT_RULE: UnlockRule = { mode: "chapters", perDay: 2 };
export const CHAPTER_CHOICES = [1, 2, 3, 5, 10];
export const WORD_CHOICES = [1000, 2000, 3000, 5000, 8000];
