/*
 * EPUB renderer adapted from english-read (MIT, © English Read contributors):
 * epubjs rendition + CFI resume + debounced progress + selection in the iframe,
 * rewritten for a client-only, local-first setup (no server, auth or database).
 */
import ePub, { type Book, type Contents, type Location, type NavItem, type Rendition } from "epubjs";
import { useEffect, useRef, useState } from "react";
import type { VocabNote } from "./types";
import { cfiSpineIndex, debounce, sentenceAround, spinePct } from "./utils";

export interface ReaderControls {
  prev: () => void;
  next: () => void;
  /** Jump to a spine index (chapter start). Refused for locked sections. */
  displaySpine: (index: number) => void;
}

export interface WordSelection {
  text: string;
  context: string;
  cfi?: string;
  /** Anchor rectangle in host viewport coordinates. */
  rect: { top: number; left: number; right: number; bottom: number };
}

export interface ReaderProgress {
  cfi: string;
  pct: number;
  spine: number;
}

interface Props {
  data: ArrayBuffer;
  initialCfi?: string;
  fontSize: number;
  /** First spine index the reader may not open (spineCount when nothing is locked). */
  lockSpine: number;
  notes: VocabNote[];
  onProgress: (p: ReaderProgress) => void;
  onReady: (c: ReaderControls, toc: NavItem[], spineCount: number) => void;
  onSelect: (s: WordSelection | null) => void;
  /** The reader tried to go past today's limit. */
  onLocked: () => void;
  onError: (message: string) => void;
}

const SWIPE_MIN = 90;
const SWIPE_MAX_VERTICAL = 80;
const MAX_SELECTION = 60;
const TAP_SLOP = 10;
const TAP_MAX_MS = 450;

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Colours for the book iframe, taken from the app theme so light/dark follow the site. */
function bookTheme() {
  return {
    color: cssVar("--ink") || "#1a2035",
    background: cssVar("--paper") || "#f6f1e7",
    link: cssVar("--terra-ink") || "#a8432a",
  };
}

function applyTheme(rendition: Rendition, fontSize: number) {
  const t = bookTheme();
  rendition.themes.register("atlas", {
    html: { background: t.background },
    body: {
      color: `${t.color} !important`,
      background: `${t.background} !important`,
      "font-family": `"Fraunces Variable", Georgia, "Songti SC", "Noto Serif SC", serif !important`,
      "line-height": "1.75 !important",
      "-webkit-text-size-adjust": "100%",
      // iOS Safari only treats elements it considers clickable as tap targets.
      cursor: "pointer",
      "-webkit-user-select": "text",
      "-webkit-tap-highlight-color": "transparent",
    },
    "p, li, div, span": { color: "inherit" },
    a: { color: `${t.link} !important` },
    img: { "max-width": "100% !important", height: "auto !important" },
    "::selection": { background: "rgba(203, 146, 44, 0.35)" },
  });
  rendition.themes.select("atlas");
  rendition.themes.fontSize(`${fontSize}px`);
}

/** Word under a click, as a Range, or null when the click landed on whitespace or a non-text node. */
export function wordRangeAt(doc: Document, x: number, y: number): Range | null {
  let node: Node | null = null;
  let offset = 0;
  const d = doc as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y);
    if (r) [node, offset] = [r.startContainer, r.startOffset];
  } else if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y);
    if (p) [node, offset] = [p.offsetNode, p.offset];
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent ?? "";
  const isWord = (c: string) => /[A-Za-z'’-]/.test(c);
  let start = Math.min(offset, text.length);
  let end = start;
  while (start > 0 && isWord(text[start - 1])) start--;
  while (end < text.length && isWord(text[end])) end++;
  const word = text.slice(start, end).replace(/^['’-]+|['’-]+$/g, "");
  if (!/[A-Za-z]/.test(word)) return null;
  const lead = text.slice(start, end).indexOf(word);
  const range = doc.createRange();
  range.setStart(node, start + lead);
  range.setEnd(node, start + lead + word.length);
  return range;
}

export function EpubReader({ data, initialCfi, fontSize, lockSpine, notes, onProgress, onReady, onSelect, onLocked, onError }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const bookRef = useRef<Book | null>(null);
  const [loading, setLoading] = useState(true);

  // Props the long-lived epub callbacks must read fresh.
  const live = useRef({ lockSpine, fontSize, onProgress, onSelect, onLocked });
  live.current = { lockSpine, fontSize, onProgress, onSelect, onLocked };
  const marked = useRef(new Set<string>());
  const lastAllowed = useRef<string | undefined>(initialCfi);
  const lastLocation = useRef<Location | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let alive = true;
    let selectedCfi = "";
    marked.current = new Set();
    // A saved position beyond today's limit is not a safe place to fall back to.
    const startSpine = initialCfi ? cfiSpineIndex(initialCfi) : null;
    const startOpen = !!initialCfi && (startSpine === null || startSpine < live.current.lockSpine);
    const startCfi = startOpen ? initialCfi : undefined;
    lastAllowed.current = startCfi;

    /** epubjs builds its view manager asynchronously; resizing earlier throws. */
    let ready = false;
    const size = () => ({ width: Math.floor(el.clientWidth) || 600, height: Math.floor(el.clientHeight) || 800 });

    const saveNow = (loc: Location) => {
      const book = bookRef.current;
      if (!book) return;
      const n = (book.spine as unknown as { length: number }).length;
      live.current.onProgress({ cfi: loc.start.cfi, pct: spinePct(loc.start.index, loc.start.displayed.page, loc.start.displayed.total, n), spine: loc.start.index });
    };
    const saveSoon = debounce(saveNow, 300);

    /** Where the current page ends, so "next" can be refused before it turns into a locked page. */
    const atLockEdge = (loc: Location | null) => !!loc && loc.end.index >= live.current.lockSpine - 1 && loc.end.displayed.page >= loc.end.displayed.total;

    const emitSelection = (contents: Contents, range: Range) => {
      const text = range.toString().trim();
      if (!text || text.length > MAX_SELECTION || text.split(/\s+/).length > 4) return;
      const frame = contents.window.frameElement as HTMLIFrameElement | null;
      if (!frame) return;
      const r = range.getBoundingClientRect();
      const f = frame.getBoundingClientRect();
      if (!r.width && !r.height) return;
      let cfi: string | undefined;
      try {
        cfi = contents.cfiFromRange(range);
      } catch {
        cfi = undefined;
      }
      if (cfi && cfi === selectedCfi) return;
      selectedCfi = cfi ?? "";
      const para = range.startContainer.parentElement?.closest("p, li, blockquote, div")?.textContent ?? range.startContainer.textContent ?? "";
      live.current.onSelect({
        text,
        context: sentenceAround(para, text),
        cfi,
        rect: { top: r.top + f.top, left: r.left + f.left, right: r.right + f.left, bottom: r.bottom + f.top },
      });
    };

    const start = async () => {
      const book = ePub(data);
      bookRef.current = book;
      try {
        await book.ready;
      } catch (e) {
        if (alive) onError(e instanceof Error ? e.message : "无法打开这本 EPUB");
        return;
      }
      if (!alive) return;
      const toc = (book.navigation?.toc ?? []) as NavItem[];
      const spineCount = (book.spine as unknown as { length: number }).length;

      const { width, height } = size();
      const rendition = book.renderTo(el, { width, height, flow: "paginated", spread: "none" });
      renditionRef.current = rendition;
      applyTheme(rendition, live.current.fontSize);

      rendition.on("relocated", (loc: Location) => {
        if (!alive) return;
        lastLocation.current = loc;
        if (loc.start.index >= live.current.lockSpine) {
          // Landed on a locked page (resumed position or a link): send the reader back to the last open page.
          live.current.onLocked();
          const back = lastAllowed.current;
          void (back ? rendition.display(back) : rendition.display(Math.max(0, live.current.lockSpine - 1)));
          return;
        }
        lastAllowed.current = loc.start.cfi;
        saveSoon(loc);
      });

      rendition.hooks.content.register((contents: Contents) => {
        const doc = contents.document;
        const win = contents.window;
        let sx = 0;
        let sy = 0;
        let st = 0;
        let lastTap = 0;
        // Select the word under (x, y). Used by both the touch-tap path and the mouse click path.
        const pickWord = (target: EventTarget | null, x: number, y: number) => {
          if ((target as HTMLElement | null)?.closest?.("a")) return;
          const sel = win.getSelection();
          if (sel && !sel.isCollapsed && sel.toString().trim()) return;
          const range = wordRangeAt(doc, x, y);
          if (!range) {
            selectedCfi = "";
            live.current.onSelect(null);
            return;
          }
          sel?.removeAllRanges();
          sel?.addRange(range);
          emitSelection(contents, range);
        };
        doc.addEventListener("touchstart", (e: TouchEvent) => {
          sx = e.touches[0]?.clientX ?? 0;
          sy = e.touches[0]?.clientY ?? 0;
          st = Date.now();
        }, { passive: true });
        doc.addEventListener("touchend", (e: TouchEvent) => {
          const t = e.changedTouches[0];
          if (!t) return;
          const dx = t.clientX - sx;
          const dy = t.clientY - sy;
          if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dy) <= SWIPE_MAX_VERTICAL && Math.abs(dx) >= Math.abs(dy)) {
            win.getSelection()?.removeAllRanges();
            live.current.onSelect(null);
            if (dx < 0) controls.next();
            else controls.prev();
            return;
          }
          // iPad/iPhone Safari does not reliably deliver "click" to a listener on the document for plain text,
          // so a short, still touch is treated as a tap on its own. A long press is left to native selection.
          if (Math.abs(dx) < TAP_SLOP && Math.abs(dy) < TAP_SLOP && Date.now() - st < TAP_MAX_MS) {
            lastTap = Date.now();
            pickWord(e.target, t.clientX, t.clientY);
          }
        }, { passive: true });
        // Mouse / trackpad / pen. A touch tap was already handled above, so its follow-up click is ignored.
        doc.addEventListener("click", (e: MouseEvent) => {
          if (Date.now() - lastTap < 700) return;
          pickWord(e.target, e.clientX, e.clientY);
        });
      });

      const onSelected = debounce((_cfiRange: string, contents: Contents) => {
        const sel = contents.window.getSelection();
        if (!alive || !sel || sel.isCollapsed || !sel.rangeCount) return;
        emitSelection(contents, sel.getRangeAt(0));
      }, 200);
      rendition.on("selected", onSelected);

      const controls: ReaderControls = {
        prev: () => void renditionRef.current?.prev(),
        next: () => {
          if (atLockEdge(lastLocation.current)) return live.current.onLocked();
          void renditionRef.current?.next();
        },
        displaySpine: (index: number) => {
          if (index >= live.current.lockSpine) return live.current.onLocked();
          void renditionRef.current?.display(index);
        },
      };
      onReady(controls, toc, spineCount);

      try {
        await rendition.display(startCfi);
      } catch {
        await rendition.display();
      }
      ready = true;
      if (alive) setLoading(false);
    };

    void start();

    const onResize = () => {
      if (!ready || !renditionRef.current) return;
      const { width, height } = size();
      try {
        renditionRef.current.resize(width, height);
      } catch {
        /* the rendition is being torn down */
      }
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);

    // Follow the site's light/dark switch.
    const mo = new MutationObserver(() => renditionRef.current && applyTheme(renditionRef.current, live.current.fontSize));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "ArrowRight") renditionRef.current && atLockEdge(lastLocation.current) ? live.current.onLocked() : void renditionRef.current?.next();
      if (e.key === "ArrowLeft") void renditionRef.current?.prev();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      alive = false;
      saveSoon.cancel();
      if (lastLocation.current && lastLocation.current.start.index < live.current.lockSpine) saveNow(lastLocation.current);
      window.removeEventListener("keydown", onKey);
      ro.disconnect();
      mo.disconnect();
      renditionRef.current?.destroy();
      bookRef.current?.destroy();
      renditionRef.current = null;
      bookRef.current = null;
    };
    // The book is created once per file; everything that changes later is read through `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (renditionRef.current) applyTheme(renditionRef.current, fontSize);
  }, [fontSize]);

  // Underline every word marked in this book, and keep the set in sync as notes come and go.
  useEffect(() => {
    const r = renditionRef.current;
    if (!r || loading) return;
    const want = new Set(notes.filter((n) => n.cfi).map((n) => n.cfi as string));
    for (const cfi of want)
      if (!marked.current.has(cfi)) {
        try {
          r.annotations.highlight(cfi, {}, undefined, "rb-note", { fill: "#cb922c", "fill-opacity": "0.32", "mix-blend-mode": "multiply" });
          marked.current.add(cfi);
        } catch {
          /* a stale CFI must not break reading */
        }
      }
    for (const cfi of [...marked.current])
      if (!want.has(cfi)) {
        try {
          r.annotations.remove(cfi, "highlight");
        } catch {
          /* already gone */
        }
        marked.current.delete(cfi);
      }
  }, [notes, loading]);

  return (
    <div className="rb-stage">
      <div ref={host} className="rb-host" />
      {loading && (
        <div className="rb-loading" role="status">
          <span className="spinner" /> 正在打开…
        </div>
      )}
    </div>
  );
}
