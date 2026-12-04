import type { Chapter } from "./types";

export interface TocLike {
  label: string;
  href: string;
  subitems?: TocLike[];
}

const leaves = (items: TocLike[]): TocLike[] => items.flatMap((i) => (i.subitems?.length ? leaves(i.subitems) : [i]));

/**
 * Turn a table of contents into unlock units.
 * `spineOf` maps a TOC href to the spine index it lives in (undefined when unknown).
 * A TOC that is only a few "Part" headings with chapters nested inside is flattened;
 * a book without a usable TOC falls back to one unit per spine item.
 */
export function deriveChapters(toc: TocLike[], spineOf: (href: string) => number | undefined, spineCount: number): Chapter[] {
  const items = toc.length < 4 && toc.some((t) => t.subitems?.length) ? leaves(toc) : toc;
  const seen = new Set<number>();
  const out: Chapter[] = [];
  for (const item of items) {
    const spine = spineOf(item.href.split("#")[0]);
    if (spine === undefined || spine < 0 || spine >= spineCount || seen.has(spine)) continue;
    seen.add(spine);
    out.push({ label: item.label.replace(/\s+/g, " ").trim(), spine });
  }
  out.sort((a, b) => a.spine - b.spine);
  if (!out.length) return Array.from({ length: spineCount }, (_, i) => ({ label: `第 ${i + 1} 节`, spine: i }));
  return out.map((c, i) => ({ ...c, label: c.label || `第 ${i + 1} 章` }));
}

/** Count English-ish words in a block of text. */
export const countWords = (text: string) => (text.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []).length;

const dec = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * Find which spine item a TOC href points to.
 * Hrefs in a TOC are relative to the TOC file while spine hrefs are relative to the package,
 * so besides an exact match a path-suffix match in either direction is accepted.
 */
export function resolveSpine(spineHrefs: string[], href: string): number | undefined {
  const h = dec(href.split("#")[0]).replace(/^\.\//, "");
  if (!h) return undefined;
  const hrefs = spineHrefs.map((s) => dec(s).replace(/^\.\//, ""));
  const exact = hrefs.indexOf(h);
  if (exact >= 0) return exact;
  const loose = hrefs.findIndex((s) => s.endsWith(`/${h}`) || h.endsWith(`/${s}`));
  return loose >= 0 ? loose : undefined;
}

/** Words per chapter, from per-spine-item word counts. Front matter before chapter 1 is not counted. */
export function chapterWords(chapters: Chapter[], spineWords: number[]): Chapter[] {
  return chapters.map((c, i) => {
    const end = i + 1 < chapters.length ? chapters[i + 1].spine : spineWords.length;
    let words = 0;
    for (let s = c.spine; s < end; s++) words += spineWords[s] ?? 0;
    return { ...c, words };
  });
}
