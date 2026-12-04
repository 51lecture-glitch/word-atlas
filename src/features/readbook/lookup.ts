import type { Atlas, WordRef } from "../../atlas/types";
import { irregularBases } from "../../lib/text";

/** Pull a single lowercase word out of selected text; null for phrases, numbers and long selections. */
export function normalizeWord(text: string): string | null {
  const t = text
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .trim()
    .replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "")
    .toLowerCase();
  return /^[a-z]+(?:['-][a-z]+)*$/.test(t) ? t : null;
}

const VOWEL = /[aeiou]/;

/** Plausible dictionary forms of an inflected word, most likely first. */
export function candidates(word: string): string[] {
  const w = word.replace(/'s$/, "").replace(/s'$/, "s");
  const out = new Set<string>([w, ...irregularBases(w)]);
  const add = (s: string) => s.length > 1 && out.add(s);
  const doubled = (s: string) => s.length > 2 && s.at(-1) === s.at(-2) && !VOWEL.test(s.at(-1)!);
  if (w.endsWith("ies")) add(`${w.slice(0, -3)}y`);
  if (w.endsWith("ied")) add(`${w.slice(0, -3)}y`);
  if (w.endsWith("ves")) {
    add(`${w.slice(0, -3)}f`);
    add(`${w.slice(0, -3)}fe`);
  }
  if (w.endsWith("es")) add(w.slice(0, -2));
  if (w.endsWith("s") && !w.endsWith("ss")) add(w.slice(0, -1));
  if (w.endsWith("ed")) {
    const s = w.slice(0, -2);
    add(s);
    add(`${s}e`);
    if (doubled(s)) add(s.slice(0, -1));
  }
  if (w.endsWith("ing")) {
    const s = w.slice(0, -3);
    add(s);
    add(`${s}e`);
    if (doubled(s)) add(s.slice(0, -1));
  }
  if (w.endsWith("ly")) {
    add(w.slice(0, -2));
    if (w.endsWith("ily")) add(`${w.slice(0, -3)}y`);
  }
  if (w.endsWith("er") || w.endsWith("est")) {
    const s = w.slice(0, w.endsWith("er") ? -2 : -3);
    add(s);
    add(`${s}e`);
    if (doubled(s)) add(s.slice(0, -1));
  }
  if (w.endsWith("ier")) add(`${w.slice(0, -3)}y`);
  if (w.endsWith("iest")) add(`${w.slice(0, -4)}y`);
  return [...out];
}

const index = new WeakMap<Atlas, Map<string, WordRef[]>>();
function byWord(atlas: Atlas) {
  let m = index.get(atlas);
  if (!m) {
    m = new Map();
    for (const r of atlas.words) {
      const k = r.word.toLowerCase();
      const list = m.get(k);
      if (list) list.push(r);
      else m.set(k, [r]);
    }
    index.set(atlas, m);
  }
  return m;
}

/**
 * Find the atlas entry for a word as it appears in a book.
 * When a word exists more than once (the YuYang list repeats some words),
 * an entry the learner already has a card for wins, otherwise the first one.
 */
export function findHeadword(atlas: Atlas, text: string, hasCard: (id: string) => boolean = () => false): WordRef | undefined {
  const word = normalizeWord(text);
  if (!word) return undefined;
  const map = byWord(atlas);
  for (const c of candidates(word)) {
    const hits = map.get(c);
    if (hits?.length) return hits.find((h) => hasCard(h.id)) ?? hits[0];
  }
  return undefined;
}
