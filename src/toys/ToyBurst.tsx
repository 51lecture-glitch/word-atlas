import { useEffect } from "react";
import { cue } from "../lib/sound";
import { store } from "../store/store";
import { toyFor } from "./data";

/** Session summary: today's new plushes pop out of the box one by one. */
export function ToyBurst({ ids }: { ids: string[] }) {
  useEffect(() => {
    if (!ids.length || !store.get().settings.sfx) return;
    const timers: ReturnType<typeof setTimeout>[] = ids.slice(0, 12).map((_, i) => setTimeout(() => void cue("ignite"), 350 + i * 160));
    return () => timers.forEach(clearTimeout);
  }, [ids.join("|")]);
  const shown = ids.slice(0, 24);
  return (
    <div className="toy-burst" aria-label={`今天捕获了 ${ids.length} 只小佐`}>
      <div className="toy-burst-row">
        {shown.map((id, i) => {
          const t = toyFor(id);
          return (
            <span key={id} className="toy toy-s3 toy-pop" style={{ "--felt": t.color, "--i": i } as React.CSSProperties} title={t.name}>
              <span className="toy-face">{t.emoji}</span>
              <small>{t.name}</small>
            </span>
          );
        })}
      </div>
      <p>今天捕获了 {ids.length} 只小佐</p>
    </div>
  );
}
