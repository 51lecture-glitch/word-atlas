/** Trailing debounce with cancel; the reader uses it for progress saves and selection events. */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let t: number | undefined;
  const run = (...a: A) => {
    window.clearTimeout(t);
    t = window.setTimeout(() => fn(...a), ms);
  };
  run.cancel = () => window.clearTimeout(t);
  return run;
}

/** The sentence around a selection, cut down so it fits a card. */
export function sentenceAround(paragraph: string, selected: string, max = 220): string {
  const flat = paragraph.replace(/\s+/g, " ").trim();
  const sel = selected.trim();
  if (!flat) return sel;
  const sentences = flat.split(/(?<=[.!?…”"])\s+/).filter(Boolean);
  const lower = sel.toLowerCase();
  const hit = sentences.find((s) => s.toLowerCase().includes(lower)) ?? flat;
  return hit.length > max ? `${hit.slice(0, max)}…` : hit;
}

/** Spine index a CFI points into ("epubcfi(/6/8!/4/2)" → 3), or null when it cannot be read. */
export function cfiSpineIndex(cfi: string): number | null {
  const m = /^epubcfi\(\/6\/(\d+)/.exec(cfi);
  return m ? Number(m[1]) / 2 - 1 : null;
}

/** Spine-based reading progress, 0–100. Cheap, and good enough to resume and to show a bar. */
export function spinePct(index: number, page: number, total: number, spineCount: number) {
  if (spineCount <= 0) return 0;
  const within = total > 0 ? page / total : 0;
  return Math.min(100, Math.max(0, ((index + within) / spineCount) * 100));
}
