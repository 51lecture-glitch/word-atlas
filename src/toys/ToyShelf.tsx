import { Share2, Shuffle } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { isMastered } from "../store/srs";
import { store, useStore } from "../store/store";
import { toyFor, type ToyState } from "./data";
import { shareToys } from "./share";

type Cards = Record<string, { st: number; s: number; seen: number }>;

export function toyState(cards: Cards, id: string, today?: Set<string>): ToyState {
  if (today?.has(id)) return 3;
  const c = cards[id];
  return c ? (isMastered(c as never) ? 2 : 1) : 0;
}

export function todaySet(cards: Cards) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const set = new Set<string>();
  for (const [id, c] of Object.entries(cards)) if (c.seen >= start.getTime()) set.add(id);
  return set;
}

const Tile = memo(function Tile({ w, state, flash }: { w: WordRef; state: ToyState; flash: boolean }) {
  const t = toyFor(w.id);
  return (
    <button
      className={`toy toy-s${state} ${flash ? "is-flash" : ""}`}
      style={{ "--felt": t.color } as React.CSSProperties}
      data-id={w.id}
      onClick={() => openWord(w.id)}
      title={state ? `${t.name} · ${w.word}` : "还没捕获的小佐"}
      aria-label={state ? `${t.name}，单词 ${w.word}` : `还没捕获的小佐，单词 ${w.word}`}
    >
      <span className="toy-face" aria-hidden="true">
        {t.emoji}
      </span>
    </button>
  );
});

type Filter = "all" | "caught" | "missing";
const FILTERS: [Filter, string][] = [
  ["all", "全部"],
  ["caught", "已捕获"],
  ["missing", "还没捕获"],
];

/** The 2D toy cabinet: one shelf per topic, one plush per word. */
export function ToyShelf({ focus }: { focus?: string | null }) {
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards) as unknown as Cards;
  const [filter, setFilter] = useState<Filter>("all");
  const root = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const today = useMemo(() => todaySet(cards), [cards]);

  const shelves = useMemo(() => {
    const by: WordRef[][] = atlas.topics.map(() => []);
    for (const w of atlas.words) by[w.topic]?.push(w);
    return by;
  }, [atlas]);

  const caught = useMemo(() => atlas.words.filter((w) => cards[w.id]).length, [atlas, cards]);

  const showFlash = (id: string, sound: "fly" | "twinkle") => {
    root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    setFlash(id);
    if (store.get().settings.sfx) void cue(sound);
  };

  useEffect(() => {
    if (!focus) return;
    setFilter("all");
    const t = setTimeout(() => showFlash(focus, "fly"), 80);
    const off = setTimeout(() => setFlash(null), 2800);
    return () => {
      clearTimeout(t);
      clearTimeout(off);
    };
  }, [focus]);

  const pickRandom = () => {
    const ids = atlas.words.filter((w) => cards[w.id]).map((w) => w.id);
    if (!ids.length) return;
    setFilter("all");
    const id = ids[Math.floor(Math.random() * ids.length)];
    setTimeout(() => showFlash(id, "twinkle"), 60);
    setTimeout(() => setFlash(null), 2800);
  };

  return (
    <div className="toyshelf" ref={root}>
      <div className="toyshelf-bar">
        <p className="toyshelf-count">
          <b>{caught.toLocaleString()}</b> / {atlas.count.toLocaleString()} 只小佐已捕获
        </p>
        <ul className="toy-legend" aria-hidden="true">
          <li><i className="lg-toy-0" />还没捕获</li>
          <li><i className="lg-toy-1" />学习中</li>
          <li><i className="lg-toy-2" />已掌握</li>
          <li><i className="lg-toy-3" />今天新捕获</li>
        </ul>
        <div className="segmented" role="group" aria-label="显示">
          {FILTERS.map(([k, label]) => (
            <button key={k} className={filter === k ? "is-on" : ""} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <button className="icon-btn" onClick={pickRandom} aria-label="随机看一只已捕获的小佐" title="随机看一只">
          <Shuffle size={17} />
        </button>
        <button className="icon-btn" onClick={() => shareToys(cards, atlas.count, atlas.words.map((w) => w.id))} aria-label="分享我的小佐屋" title="分享">
          <Share2 size={17} />
        </button>
      </div>

      {shelves.map((words, t) => {
        const items = filter === "all" ? words : words.filter((w) => (filter === "caught" ? cards[w.id] : !cards[w.id]));
        if (!items.length) return null;
        const got = words.reduce((n, w) => n + (cards[w.id] ? 1 : 0), 0);
        return (
          <section className="shelf" key={t} aria-label={atlas.topics[t][1]}>
            <header>
              <h3>{atlas.topics[t][1]}</h3>
              <span>
                {got} / {words.length}
              </span>
            </header>
            <div className="shelf-row">
              {items.map((w) => (
                <Tile key={w.id} w={w} state={toyState(cards, w.id, today)} flash={flash === w.id} />
              ))}
            </div>
          </section>
        );
      })}
      <p className="toyshelf-hint">点一只小佐，打开它的单词</p>
    </div>
  );
}
