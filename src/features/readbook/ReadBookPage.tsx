import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Lock, ListTree, Plus, Settings2, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { go } from "../../lib/router";
import { dayKey } from "../../store/store";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { bookId as hashBook, describeEpub } from "./importEpub";
import { EpubReader, type ReaderControls, type ReaderProgress, type WordSelection } from "./EpubReader";
import { loadBlob, readbook, saveBlob, useReadbook } from "./storage";
import { CHAPTER_CHOICES, WORD_CHOICES, type BookMeta, type UnlockRule } from "./types";
import { addDays, chapterOfSpine, hasWordCounts, lockSpineIndex, unlockedChapters } from "./unlock";
import { WordPopup } from "./WordPopup";
import "./readbook.css";

interface LibraryItem {
  title: string;
  author?: string;
  file: string;
}

const base = import.meta.env.BASE_URL;

/** Route target for #/readbook (library) and #/readbook?b=<id> (reader). */
export default function ReadBookPage({ book }: { book?: string }) {
  return book ? <Reader id={book} /> : <Library />;
}

/* ---------------------------------------------------------------- library */

async function importBuffer(buf: ArrayBuffer, name: string, onStep: (text: string) => void): Promise<string> {
  const id = await hashBook(buf);
  if (readbook.get().books.some((b) => b.id === id)) return id;
  onStep("正在分析章节…");
  const meta = await describeEpub(buf, name.replace(/\.epub$/i, ""), (d, t) => onStep(`正在分析章节 ${d}/${t}`));
  const where = await saveBlob(id, new Blob([buf], { type: "application/epub+zip" }));
  readbook.upsertBook({ ...meta, id });
  if (where === "memory") toast("浏览器不允许保存文件，这本书只在本次打开期间可用", "warn");
  return id;
}

function Library() {
  const books = useReadbook((s) => s.books);
  const [busy, setBusy] = useState<string | null>(null);
  const [shelf, setShelf] = useState<LibraryItem[]>([]);
  const [url, setUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch(`${base}readbook/library.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((j: unknown) => Array.isArray(j) && setShelf(j.filter((x): x is LibraryItem => !!x && typeof x.title === "string" && typeof x.file === "string")))
      .catch(() => null);
  }, []);

  const run = async (name: string, get: () => Promise<ArrayBuffer>) => {
    if (busy) return;
    setBusy("正在读取…");
    try {
      const id = await importBuffer(await get(), name, setBusy);
      go({ page: "readbook", book: id });
    } catch (e) {
      toast(e instanceof Error ? e.message : "导入失败，请确认这是一个有效的 EPUB 文件", "warn");
    } finally {
      setBusy(null);
    }
  };

  const fromUrl = (u: string, name: string) =>
    run(name, async () => {
      const r = await fetch(u);
      if (!r.ok) throw new Error(`下载失败（${r.status}）`);
      return r.arrayBuffer();
    });

  return (
    <div className="page rb-page">
      <header className="page-head">
        <p className="eyebrow">阅读 · Reading</p>
        <h1 className="display">读一本书，顺手把生词带回来。</h1>
        <p className="lede">选一本 EPUB，每天解锁几章。点一下生词就能查，加入生词本后会自动进入复习。书和进度只保存在这个浏览器里。</p>
      </header>

      <section className="panel rb-import">
        <h3 className="eyebrow">添加书籍</h3>
        <div className="rb-import-row">
          <button className="btn btn-primary" disabled={!!busy} onClick={() => input.current?.click()}>
            <Upload size={17} /> 选择本地 EPUB
          </button>
          <input ref={input} type="file" accept=".epub,application/epub+zip" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void run(f.name, () => f.arrayBuffer());
          }} />
          <form className="rb-url" onSubmit={(e) => {
            e.preventDefault();
            const u = url.trim();
            if (u) void fromUrl(u, u.split("/").pop() ?? "book");
          }}>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="或粘贴 EPUB 链接（对方网站需允许跨域）" inputMode="url" aria-label="EPUB 链接" />
            <button className="btn btn-ghost" disabled={!!busy || !url.trim()}>
              导入
            </button>
          </form>
        </div>
        {busy && (
          <p className="muted" role="status">
            <span className="spinner" /> {busy}
          </p>
        )}
        <p className="muted">公共领域的英文书可以在 Project Gutenberg 下载 EPUB（选 “EPUB3 (E-readers)” 或 “no images”），再用上面的按钮添加。</p>
      </section>

      {shelf.length > 0 && (
        <section className="panel">
          <h3 className="eyebrow">自建书库</h3>
          <ul className="rb-shelf">
            {shelf.map((b) => (
              <li key={b.file}>
                <div>
                  <b>{b.title}</b>
                  {b.author && <small>{b.author}</small>}
                </div>
                <button className="btn btn-ghost" disabled={!!busy} onClick={() => void fromUrl(`${base}readbook/books/${b.file}`, b.file)}>
                  <Plus size={16} /> 添加
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rb-books">
        <h3 className="eyebrow">我的书架</h3>
        {books.length === 0 ? (
          <p className="muted">还没有书。添加一本开始吧。</p>
        ) : (
          <ul className="rb-grid">
            {books.map((b) => (
              <BookCard key={b.id} book={b} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function BookCard({ book }: { book: BookMeta }) {
  const today = dayKey();
  const open = unlockedChapters(book.chapters, book.rule, book.startedOn, today);
  const total = book.chapters.length;
  return (
    <li className="panel rb-card">
      <a href={`#/readbook?b=${book.id}`} className="rb-card-main">
        <BookOpen size={22} strokeWidth={1.6} />
        <b>{book.title}</b>
        {book.author && <small>{book.author}</small>}
        <span className="rb-card-meta">
          今日可读到第 {open} / {total} 章 · 已读 {Math.round(book.position?.pct ?? 0)}%
        </span>
        <span className="rb-bar">
          <span style={{ width: `${book.position?.pct ?? 0}%` }} />
        </span>
      </a>
      <button
        className="icon-btn"
        aria-label={`删除《${book.title}》`}
        onClick={() => {
          if (confirm(`从书架删除《${book.title}》？标注的生词记录也会一起删除，已加入复习队列的单词不受影响。`)) void readbook.removeBook(book.id);
        }}
      >
        <Trash2 size={17} />
      </button>
    </li>
  );
}

/* ----------------------------------------------------------------- reader */

function Reader({ id }: { id: string }) {
  const meta = useReadbook((s) => s.books.find((b) => b.id === id));
  const allNotes = useReadbook((s) => s.notes);
  const fontSize = useReadbook((s) => s.fontSize);
  const notes = useMemo(() => allNotes.filter((n) => n.bookId === id), [allNotes, id]);

  const [data, setData] = useState<ArrayBuffer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [controls, setControls] = useState<ReaderControls | null>(null);
  const [selection, setSelection] = useState<WordSelection | null>(null);
  const [sheet, setSheet] = useState<null | "toc" | "notes" | "rule">(null);
  const [today, setToday] = useState(dayKey);
  const [spine, setSpine] = useState(0);
  const [pct, setPct] = useState(meta?.position?.pct ?? 0);
  const lastLockToast = useRef(0);

  useEffect(() => {
    let live = true;
    loadBlob(id).then(
      async (blob) => {
        if (!live) return;
        if (!blob) return setError("这本书的文件不在这个浏览器里了，请从书架删除后重新添加。");
        setData(await blob.arrayBuffer());
      },
      () => live && setError("无法读取这本书"),
    );
    return () => {
      live = false;
    };
  }, [id]);

  // A new day may start while the page stays open (or the tab sits in the background).
  useEffect(() => {
    const tick = () => setToday(dayKey());
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    const t = window.setInterval(tick, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
      window.clearInterval(t);
    };
  }, []);

  const open = meta ? unlockedChapters(meta.chapters, meta.rule, meta.startedOn, today) : 0;
  const total = meta?.chapters.length ?? 0;
  const lock = meta ? lockSpineIndex(meta.chapters, open, meta.spineCount) : 0;
  const tomorrow = meta ? unlockedChapters(meta.chapters, meta.rule, meta.startedOn, addDays(today, 1)) : 0;

  const onProgress = useCallback(
    (p: ReaderProgress) => {
      setSpine(p.spine);
      setPct(p.pct);
      readbook.updateBook(id, { position: { cfi: p.cfi, pct: p.pct, at: Date.now() } });
    },
    [id],
  );
  const onLocked = useCallback(() => {
    if (Date.now() - lastLockToast.current < 1500) return;
    lastLockToast.current = Date.now();
    toast(`今天先读到第 ${open} 章，明天解锁下一章`, "warn");
  }, [open]);
  const onReady = useCallback((c: ReaderControls) => setControls(c), []);

  if (!meta)
    return (
      <div className="page rb-page">
        <p className="lede">找不到这本书。</p>
        <a className="btn btn-primary" href="#/readbook">
          回到书架
        </a>
      </div>
    );

  const chapterIdx = chapterOfSpine(meta.chapters, spine);
  const chapter = chapterIdx >= 0 ? meta.chapters[chapterIdx] : undefined;
  const lastOpen = meta.chapters[Math.max(0, open - 1)];

  return (
    <div className="rb-reader">
      <header className="rb-top">
        <a className="icon-btn" href="#/readbook" aria-label="回到书架">
          <ArrowLeft size={20} />
        </a>
        <div className="rb-title">
          <b>{meta.title}</b>
          <small>{chapter ? chapter.label : "前言"}</small>
        </div>
        <div className="rb-tools">
          <button className="icon-btn" aria-label="字号变小" onClick={() => readbook.setFontSize(fontSize - 1)}>
            <span className="rb-a rb-a-s">A</span>
          </button>
          <button className="icon-btn" aria-label="字号变大" onClick={() => readbook.setFontSize(fontSize + 1)}>
            <span className="rb-a">A</span>
          </button>
          <button className="icon-btn" aria-label="目录" onClick={() => setSheet("toc")}>
            <ListTree size={19} />
          </button>
          <button className="icon-btn rb-notes-btn" aria-label="本书生词" onClick={() => setSheet("notes")}>
            <BookOpen size={19} />
            {notes.length > 0 && <i>{notes.length}</i>}
          </button>
          <button className="icon-btn" aria-label="每日解锁设置" onClick={() => setSheet("rule")}>
            <Settings2 size={19} />
          </button>
        </div>
      </header>

      <div className="rb-unlock" role="status">
        <Lock size={14} />
        {open >= total ? (
          <span>全书已解锁，共 {total} 章</span>
        ) : (
          <span>
            今日可读到第 <b>{open}</b> 章{lastOpen ? `「${lastOpen.label}」` : ""}，共 {total} 章
            {tomorrow > open ? ` · 明天解锁到第 ${tomorrow} 章` : ""}
          </span>
        )}
      </div>

      {error ? (
        <p className="lede rb-error">{error}</p>
      ) : data ? (
        <EpubReader
          key={id}
          data={data}
          initialCfi={meta.position?.cfi}
          fontSize={fontSize}
          lockSpine={lock}
          notes={notes}
          onProgress={onProgress}
          onReady={onReady}
          onSelect={setSelection}
          onLocked={onLocked}
          onError={setError}
        />
      ) : (
        <div className="rb-loading" role="status">
          <span className="spinner" /> 正在打开…
        </div>
      )}

      <footer className="rb-bottom">
        <button className="btn btn-ghost" onClick={() => controls?.prev()} aria-label="上一页">
          <ChevronLeft size={18} /> 上一页
        </button>
        <span className="rb-pos">
          {chapter ? `第 ${chapterIdx + 1} 章` : "前言"} · {Math.round(pct)}%
        </span>
        <button className="btn btn-ghost" onClick={() => controls?.next()} aria-label="下一页">
          下一页 <ChevronRight size={18} />
        </button>
      </footer>

      {selection && <WordPopup selection={selection} bookId={id} marked={notes.some((n) => !!n.cfi && n.cfi === selection.cfi)} onClose={() => setSelection(null)} />}

      <Sheet open={sheet === "toc"} onClose={() => setSheet(null)} label="目录" className="rb-sheet">
        <h2 className="sheet-title">目录</h2>
        <ol className="rb-toc">
          {meta.chapters.map((c, i) => {
            const locked = i >= open;
            return (
              <li key={`${c.spine}-${i}`}>
                <button
                  disabled={locked}
                  className={i === chapterIdx ? "is-on" : ""}
                  onClick={() => {
                    controls?.displaySpine(c.spine);
                    setSheet(null);
                  }}
                >
                  <span>{i + 1}</span>
                  <em>{c.label}</em>
                  {locked && <Lock size={14} aria-label="尚未解锁" />}
                </button>
              </li>
            );
          })}
        </ol>
      </Sheet>

      <Sheet open={sheet === "notes"} onClose={() => setSheet(null)} label="本书生词" className="rb-sheet">
        <h2 className="sheet-title">本书生词 · {notes.length}</h2>
        {notes.length === 0 ? (
          <p className="muted">点书里的单词，加入生词本后会出现在这里。</p>
        ) : (
          <ul className="rb-notes">
            {[...notes].reverse().map((n) => (
              <li key={n.id}>
                <div>
                  <b lang="en">{n.word}</b>
                  <span className={`rb-tag ${n.atlasId ? "is-queue" : ""}`}>{n.atlasId ? "已加入复习" : "仅标注"}</span>
                  {n.context && <p lang="en">{n.context}</p>}
                </div>
                <button className="icon-btn" aria-label={`删除标注 ${n.word}`} onClick={() => readbook.removeNote(n.id)}>
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="muted">删除标注只会去掉书里的下划线，不会把单词从复习队列里移除。</p>
      </Sheet>

      <Sheet open={sheet === "rule"} onClose={() => setSheet(null)} label="每日解锁设置" className="rb-sheet">
        <RuleEditor meta={meta} today={today} />
      </Sheet>
    </div>
  );
}

function RuleEditor({ meta, today }: { meta: BookMeta; today: string }) {
  const counted = hasWordCounts(meta.chapters);
  const set = (rule: UnlockRule) => readbook.updateBook(meta.id, { rule }, true);
  const choices = meta.rule.mode === "words" ? WORD_CHOICES : CHAPTER_CHOICES;
  return (
    <>
      <h2 className="sheet-title">每日解锁</h2>
      <p className="muted">每天只开放一部分章节，读完今天的再等明天，帮你养成每天读一点的习惯。</p>
      <h3 className="eyebrow">按什么解锁</h3>
      <div className="segmented">
        <button className={meta.rule.mode === "chapters" ? "is-on" : ""} onClick={() => set({ mode: "chapters", perDay: CHAPTER_CHOICES[1] })}>
          按章节
        </button>
        <button className={meta.rule.mode === "words" ? "is-on" : ""} disabled={!counted} onClick={() => set({ mode: "words", perDay: WORD_CHOICES[1] })}>
          按字数
        </button>
      </div>
      {!counted && <p className="muted">这本书没能统计字数，只能按章节解锁。</p>}
      <h3 className="eyebrow">{meta.rule.mode === "words" ? "每天解锁（词）" : "每天解锁（章）"}</h3>
      <div className="segmented">
        {choices.map((n) => (
          <button key={n} className={meta.rule.perDay === n ? "is-on" : ""} onClick={() => set({ ...meta.rule, perDay: n })}>
            {n}
          </button>
        ))}
      </div>
      <p className="muted">
        从 {meta.startedOn} 开始计算，今天是第 {Math.max(0, Math.round((Date.parse(today) - Date.parse(meta.startedOn)) / 86_400_000)) + 1} 天。
        {meta.rule.mode === "words" ? "按字数时，下一章放得下才会解锁，每天至少开放一章。" : ""}
      </p>
      <button
        className="btn btn-ghost"
        onClick={() => {
          if (confirm("把今天当作第 1 天重新计算？已读到的位置不变，但超出第 1 天范围的章节会重新上锁。")) readbook.updateBook(meta.id, { startedOn: today }, true);
        }}
      >
        从今天重新开始计算
      </button>
    </>
  );
}
