import type { Chapter, UnlockRule } from "./types";

const DAY = 86_400_000;
const parse = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Whole days from one local date key (YYYY-MM-DD) to another. */
export const daysBetween = (from: string, to: string) => Math.round((parse(to) - parse(from)) / DAY);

export function addDays(key: string, n: number) {
  const d = new Date(parse(key) + n * DAY);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** The "words" mode needs every chapter measured; otherwise it quietly behaves like "chapters". */
export const hasWordCounts = (chapters: Chapter[]) => chapters.length > 0 && chapters.every((c) => typeof c.words === "number");

/**
 * How many chapters are open on `today`.
 * Day 1 (the start date) gets one day's allowance and every later day adds another.
 * At least one chapter is always open so a long first chapter never locks the book.
 */
export function unlockedChapters(chapters: Chapter[], rule: UnlockRule, startedOn: string, today: string): number {
  const total = chapters.length;
  if (!total) return 0;
  const days = Math.max(0, daysBetween(startedOn, today));
  const budget = Math.max(1, rule.perDay) * (days + 1);
  if (rule.mode === "words" && hasWordCounts(chapters)) {
    let count = 0;
    let sum = 0;
    for (const c of chapters) {
      if (count > 0 && sum + (c.words ?? 0) > budget) break;
      sum += c.words ?? 0;
      count++;
    }
    return count;
  }
  return Math.min(total, Math.max(1, Math.floor(budget)));
}

/** First spine index the reader may not open; `spineCount` when the whole book is open. */
export function lockSpineIndex(chapters: Chapter[], unlocked: number, spineCount: number): number {
  if (unlocked >= chapters.length) return spineCount;
  return Math.max(0, chapters[unlocked].spine);
}

/** Index of the chapter a spine item belongs to, or -1 for front matter before the first chapter. */
export function chapterOfSpine(chapters: Chapter[], spine: number): number {
  let found = -1;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].spine <= spine) found = i;
    else break;
  }
  return found;
}
