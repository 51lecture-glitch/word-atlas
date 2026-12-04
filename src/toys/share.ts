import { toast } from "../ui/Toast";
import { toyFor } from "./data";

const SERIF = '"Fraunces Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
const SANS = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** "My toy house": a 4:5 poster with the plushes caught so far. */
export async function shareToys(cards: Record<string, unknown>, total: number, order: string[]) {
  try {
    const W = 1080;
    const H = 1350;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    await document.fonts.load(`600 72px ${SERIF}`).catch(() => null);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#fff3d9");
    bg.addColorStop(1, "#ffd9e4");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    const caught = order.filter((id) => cards[id]);
    const pad = 72;
    g.fillStyle = "rgba(60,40,30,.6)";
    g.font = `500 28px ${SANS}`;
    g.fillText("我的小佐屋", pad, 110);
    g.fillStyle = "#3b2a22";
    g.font = `600 76px ${SERIF}`;
    g.fillText(`已捕获 ${caught.length.toLocaleString()} 只小佐`, pad, 196);

    // Up to 7×8 plushes, sampled evenly from everything caught.
    const cols = 7;
    const rows = 8;
    const cell = (W - pad * 2) / cols;
    const slots = cols * rows;
    const step = Math.max(1, caught.length / slots);
    for (let i = 0; i < slots; i++) {
      const x = pad + (i % cols) * cell;
      const y = 250 + Math.floor(i / cols) * (cell + 6);
      const id = caught[Math.floor(i * step)];
      const t = id && i * step < caught.length ? toyFor(id) : null;
      g.beginPath();
      g.roundRect(x + 5, y + 5, cell - 10, cell - 10, 28);
      g.fillStyle = t ? t.color : "rgba(120,90,70,.12)";
      g.fill();
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `${Math.round(cell * 0.52)}px ${EMOJI}`;
      g.globalAlpha = t ? 1 : 0.35;
      g.fillStyle = "#000";
      g.fillText(t ? t.emoji : "🧸", x + cell / 2, y + cell / 2 + 4);
      g.globalAlpha = 1;
    }
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `400 28px ${SANS}`;
    g.fillStyle = "rgba(60,40,30,.6)";
    g.fillText(`共 ${total.toLocaleString()} 个词 · 每学会一个，就捕获一只小佐`, pad, 1248);
    g.fillStyle = "rgba(60,40,30,.16)";
    g.fillRect(pad, H - 66, W - pad * 2, 1);
    g.fillStyle = "#3b2a22";
    g.font = `600 30px ${SERIF}`;
    g.fillText("小佐背单词 · Word Atlas", pad, H - 26);
    g.font = `400 24px ${SANS}`;
    g.fillStyle = "rgba(60,40,30,.55)";
    const tag = "一词一佐，捕获雅思";
    g.fillText(tag, W - pad - g.measureText(tag).width, H - 28);

    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) throw new Error("no blob");
    const file = new File([blob], "word-atlas-toys.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => null);
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("小佐屋已保存", "ok");
  } catch {
    toast("图片生成失败", "warn");
  }
}
