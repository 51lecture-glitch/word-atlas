import { Check, Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtlas, useEntry } from "../../atlas/context";
import { play } from "../../lib/audio";
import { openWord } from "../../lib/router";
import { splitHighlight } from "../../lib/text";
import { useStore } from "../../store/store";
import { toast } from "../../ui/Toast";
import { bridgeToFsrs } from "./bridge";
import type { WordSelection } from "./EpubReader";
import { findHeadword, normalizeWord } from "./lookup";
import { readbook } from "./storage";

/** Small definition card for a word tapped in the book; marking it feeds the FSRS review queue. */
export function WordPopup({ selection, bookId, marked, onClose }: { selection: WordSelection; bookId: string; marked: boolean; onClose: () => void }) {
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const accent = useStore((s) => s.settings.accent);
  const root = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<null | "review" | "note">(null);

  const word = normalizeWord(selection.text) ?? selection.text.trim();
  const ref = useMemo(() => findHeadword(atlas, selection.text, (id) => !!cards[id]), [atlas, selection.text, cards]);
  const { entry } = useEntry(ref?.id);
  const inQueue = !!ref && !!cards[ref.id];

  useEffect(() => {
    setDone(null);
  }, [selection.text, selection.cfi]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && onClose();
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [onClose]);

  const width = Math.min(340, window.innerWidth - 24);
  const { rect } = selection;
  const left = Math.min(Math.max(12, (rect.left + rect.right) / 2 - width / 2), window.innerWidth - width - 12);
  const below = rect.bottom + 300 < window.innerHeight || rect.top < 300;
  const pos = below ? { top: rect.bottom + 10 } : { bottom: window.innerHeight - rect.top + 10 };

  const mark = (review: boolean) => {
    readbook.addNote({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      bookId,
      word: selection.text.trim(),
      atlasId: ref?.id,
      context: selection.context,
      cfi: selection.cfi,
      at: Date.now(),
    });
    if (review && ref) {
      const result = bridgeToFsrs(ref.id);
      toast(result === "added" ? `「${ref.word}」已加入复习队列` : `「${ref.word}」已经在复习队列里`, "ok");
    } else toast("已标注", "ok");
    setDone(review ? "review" : "note");
  };

  const parts = splitHighlight(selection.context, word);
  const ipa = entry ? (accent === "uk" ? entry.uk : entry.us) || entry.uk || entry.us : ref?.ipa;
  const sense = entry?.senses[0];
  const marking = done || marked;

  return (
    <div ref={root} className="rb-pop" style={{ width, left, ...pos }} role="dialog" aria-label={`查词：${word}`}>
      <header className="rb-pop-head">
        <div>
          <b lang="en">{ref?.word ?? word}</b>
          {ipa && <span className="rb-ipa">{ipa}</span>}
          {ref && ref.word.toLowerCase() !== word && <small>原形 · 书中为 {selection.text.trim()}</small>}
        </div>
        {ref && (
          <button className="icon-btn" aria-label="发音" onClick={() => void play(entry ? atlas.audio(entry, accent) : null, ref.word, accent)}>
            <Volume2 size={18} />
          </button>
        )}
      </header>

      {ref ? (
        <div className="rb-pop-body">
          <p className="rb-gloss">
            {sense ? (
              <>
                <span className="pos">{sense.pos}</span> {sense.zh}
              </>
            ) : (
              ref.zh
            )}
          </p>
          {sense?.en && <p className="rb-def" lang="en">{sense.en}</p>}
          {entry?.ex[0] && (
            <p className="rb-ex" lang="en">
              {entry.ex[0].en}
              <small>{entry.ex[0].zh}</small>
            </p>
          )}
        </div>
      ) : (
        <p className="rb-pop-body rb-miss">词库里暂时没有「{word}」。可以先标注下来，之后在「本书生词」里回看；它不会进入复习队列。</p>
      )}

      {selection.context && (
        <p className="rb-ctx" lang="en">
          {parts ? (
            <>
              {parts[0]}
              <mark>{parts[1]}</mark>
              {parts[2]}
            </>
          ) : (
            selection.context
          )}
        </p>
      )}

      <footer className="rb-pop-actions">
        {marking ? (
          <span className="rb-done">
            <Check size={16} /> {done === "note" || (!done && !inQueue) ? "已标注" : "已在复习队列，今日页面可复习"}
          </span>
        ) : ref && !inQueue ? (
          <button className="btn btn-primary" onClick={() => mark(true)}>
            加入生词本，自动复习
          </button>
        ) : (
          <button className="btn btn-primary" onClick={() => mark(false)}>
            {inQueue ? "已在复习队列 · 只标注" : "只标注"}
          </button>
        )}
        {ref && (
          <button className="btn btn-ghost" onClick={() => openWord(ref.id)}>
            完整词条
          </button>
        )}
      </footer>
    </div>
  );
}
