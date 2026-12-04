import ePub from "epubjs";
import { dayKey } from "../../store/store";
import { chapterWords, countWords, deriveChapters, resolveSpine, type TocLike } from "./chapters";
import { DEFAULT_RULE, type BookMeta } from "./types";

/** Read an EPUB far enough to describe it: title, author, chapters and per-chapter word counts. */
export async function describeEpub(data: ArrayBuffer, fallbackTitle: string, onStep?: (done: number, total: number) => void): Promise<Omit<BookMeta, "id">> {
  const book = ePub(data);
  try {
    await book.ready;
    const meta = await book.loaded.metadata;
    const nav = await book.loaded.navigation;
    const spine = book.spine as unknown as { length: number; get(i: number): { href: string; load(r: unknown): Promise<Element>; unload(): void } };
    const spineCount = spine.length;
    if (!spineCount) throw new Error("这本 EPUB 没有可阅读的内容");

    const hrefs = Array.from({ length: spineCount }, (_, i) => spine.get(i).href);
    const toc = (nav.toc ?? []) as unknown as TocLike[];
    let chapters = deriveChapters(toc, (h) => resolveSpine(hrefs, h), spineCount);

    // Count words per spine item so the "unlock by words" mode works; a broken item counts as zero.
    const counts: number[] = [];
    for (let i = 0; i < spineCount; i++) {
      const item = spine.get(i);
      try {
        const root = await item.load(book.load.bind(book));
        counts.push(countWords(root.textContent ?? ""));
      } catch {
        counts.push(0);
      }
      item.unload();
      onStep?.(i + 1, spineCount);
    }
    chapters = chapterWords(chapters, counts);

    return {
      title: (meta.title || fallbackTitle).trim(),
      author: (meta.creator || "").trim(),
      addedAt: Date.now(),
      startedOn: dayKey(),
      spineCount,
      chapters,
      rule: DEFAULT_RULE,
    };
  } finally {
    book.destroy();
  }
}

/** Stable id so importing the same file twice reopens the book instead of duplicating it. */
export async function bookId(data: ArrayBuffer): Promise<string> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `b${data.byteLength.toString(36)}${Date.now().toString(36)}`;
  }
}
