import { useSyncExternalStore } from "react";
import { DEFAULT_RULE, type BookMeta, type UnlockMode, type VocabNote } from "./types";

/**
 * Local-first storage for the reader.
 * Book metadata, reading position and marked words live in localStorage (small, synchronous);
 * the EPUB files themselves live in IndexedDB (megabytes). Nothing leaves the browser.
 */

const KEY = "word-atlas:readbook:v1";

export interface ReadbookState {
  books: BookMeta[];
  notes: VocabNote[];
  fontSize: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const int = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : d);

/** Stored data is untrusted: keep only well-formed books and notes. */
export function sanitize(raw: unknown): ReadbookState {
  const out: ReadbookState = { books: [], notes: [], fontSize: 19 };
  if (!isObj(raw)) return out;
  if (typeof raw.fontSize === "number" && raw.fontSize >= 12 && raw.fontSize <= 36) out.fontSize = Math.round(raw.fontSize);
  for (const b of Array.isArray(raw.books) ? raw.books : []) {
    if (!isObj(b) || !str(b.id) || !str(b.startedOn).match(/^\d{4}-\d{2}-\d{2}$/)) continue;
    const chapters = (Array.isArray(b.chapters) ? b.chapters : [])
      .filter((c): c is Record<string, unknown> => isObj(c) && typeof c.spine === "number")
      .map((c) => ({ label: str(c.label), spine: int(c.spine, 0), ...(typeof c.words === "number" ? { words: Math.max(0, int(c.words, 0)) } : {}) }));
    const rule = isObj(b.rule) && (b.rule.mode === "chapters" || b.rule.mode === "words") && typeof b.rule.perDay === "number" && b.rule.perDay > 0 ? { mode: b.rule.mode as UnlockMode, perDay: Math.round(b.rule.perDay) } : DEFAULT_RULE;
    const pos = isObj(b.position) && str(b.position.cfi) ? { cfi: str(b.position.cfi), pct: Math.min(100, Math.max(0, Number(b.position.pct) || 0)), at: int(b.position.at, 0) } : undefined;
    out.books.push({ id: str(b.id), title: str(b.title, "未命名"), author: str(b.author), addedAt: int(b.addedAt, 0), startedOn: str(b.startedOn), spineCount: int(b.spineCount, 0), chapters, rule, position: pos });
  }
  for (const n of Array.isArray(raw.notes) ? raw.notes : []) {
    if (!isObj(n) || !str(n.id) || !str(n.word)) continue;
    out.notes.push({ id: str(n.id), bookId: str(n.bookId), word: str(n.word), atlasId: str(n.atlasId) || undefined, context: str(n.context), cfi: str(n.cfi) || undefined, at: int(n.at, 0) });
  }
  return out.notes.length > 5000 ? { ...out, notes: out.notes.slice(-5000) } : out;
}

function load(): ReadbookState {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitize(null);
  }
}

let state: ReadbookState = typeof localStorage === "undefined" ? sanitize(null) : load();
const subs = new Set<() => void>();
let timer: number | undefined;

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}
function commit(next: ReadbookState, immediate = false) {
  state = next;
  subs.forEach((f) => f());
  if (immediate) persist();
  else {
    window.clearTimeout(timer);
    timer = window.setTimeout(persist, 400);
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", persist);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && persist());
}

export const readbook = {
  get: () => state,
  subscribe(f: () => void) {
    subs.add(f);
    return () => subs.delete(f);
  },
  upsertBook(book: BookMeta) {
    commit({ ...state, books: state.books.some((b) => b.id === book.id) ? state.books.map((b) => (b.id === book.id ? book : b)) : [book, ...state.books] }, true);
  },
  updateBook(id: string, patch: Partial<BookMeta>, immediate = false) {
    commit({ ...state, books: state.books.map((b) => (b.id === id ? { ...b, ...patch } : b)) }, immediate);
  },
  async removeBook(id: string) {
    commit({ ...state, books: state.books.filter((b) => b.id !== id), notes: state.notes.filter((n) => n.bookId !== id) }, true);
    await deleteBlob(id);
  },
  addNote(note: VocabNote) {
    commit({ ...state, notes: [...state.notes.filter((n) => !(n.bookId === note.bookId && n.word.toLowerCase() === note.word.toLowerCase() && n.cfi === note.cfi)), note] }, true);
  },
  removeNote(id: string) {
    commit({ ...state, notes: state.notes.filter((n) => n.id !== id) }, true);
  },
  setFontSize(fontSize: number) {
    commit({ ...state, fontSize: Math.min(36, Math.max(12, Math.round(fontSize))) });
  },
};

export function useReadbook<T>(select: (s: ReadbookState) => T): T {
  return useSyncExternalStore(readbook.subscribe, () => select(state), () => select(state));
}

/* ---------- EPUB files (IndexedDB, with an in-memory fallback for private windows) ---------- */

const memory = new Map<string, Blob>();
let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open("word-atlas-readbook", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("books");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = run(d.transaction("books", mode).objectStore("books"));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBlob(id: string, blob: Blob): Promise<"disk" | "memory"> {
  memory.set(id, blob);
  try {
    await tx("readwrite", (s) => s.put(blob, id));
    return "disk";
  } catch {
    return "memory";
  }
}

export async function loadBlob(id: string): Promise<Blob | null> {
  try {
    const hit = await tx<Blob | undefined>("readonly", (s) => s.get(id));
    if (hit) return hit;
  } catch {
    /* fall through to memory */
  }
  return memory.get(id) ?? null;
}

async function deleteBlob(id: string) {
  memory.delete(id);
  try {
    await tx("readwrite", (s) => s.delete(id));
  } catch {
    /* nothing to delete */
  }
}
