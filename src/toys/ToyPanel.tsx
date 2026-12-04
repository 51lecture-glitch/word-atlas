import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { go } from "../lib/router";
import { useStore } from "../store/store";
import { toyFor } from "./data";
import { todaySet } from "./ToyShelf";

/** Today's home card: a small row of the plushes caught most recently. */
export function ToyPanel({ learned, total }: { learned: number; total: number }) {
  const cards = useStore((s) => s.progress.cards) as never as Record<string, { seen: number; st: number; s: number }>;
  const today = useMemo(() => todaySet(cards), [cards]);
  const recent = useMemo(
    () =>
      Object.entries(cards)
        .sort((a, b) => b[1].seen - a[1].seen)
        .slice(0, 14)
        .map(([id]) => id),
    [cards],
  );
  const open = () => go({ page: "atlas", view: "galaxy" });
  return (
    <section className="toy-panel" onClick={open} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open()}>
      <div className="toy-panel-copy">
        <p className="eyebrow">你的小佐屋</p>
        <h3>
          已捕获 <b>{learned.toLocaleString()}</b> 只小佐
        </h3>
        <p>
          {learned
            ? `还有 ${(total - learned).toLocaleString()} 只在等你。${today.size ? `今天新捕获了 ${today.size} 只！` : ""}`
            : `${total.toLocaleString()} 个词，就有 ${total.toLocaleString()} 只小佐。学会一个，就捕获一只。`}
        </p>
        <span className="btn btn-glass">
          进入小佐屋 <ArrowRight size={18} />
        </span>
      </div>
      <div className="toy-panel-row" aria-hidden="true">
        {recent.length
          ? recent.map((id, i) => {
              const t = toyFor(id);
              return (
                <span key={id} className={`toy toy-s${today.has(id) ? 3 : 1}`} style={{ "--felt": t.color, "--i": i } as React.CSSProperties}>
                  <span className="toy-face">{t.emoji}</span>
                </span>
              );
            })
          : Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="toy toy-s0">
                <span className="toy-face">🧸</span>
              </span>
            ))}
      </div>
    </section>
  );
}
