import { hashSeed } from "../lib/text";

/** Every plush is a "佐": 猫佐, 狗佐, 熊佐 … */
export const SPECIES: readonly [emoji: string, name: string][] = [
  ["🐱", "猫"], ["🐶", "狗"], ["🐻", "熊"], ["🐰", "兔"], ["🐼", "熊猫"], ["🦊", "狐狸"], ["🐷", "小猪"], ["🐸", "青蛙"],
  ["🐯", "老虎"], ["🦁", "狮子"], ["🐮", "小牛"], ["🐵", "猴"], ["🐧", "企鹅"], ["🐥", "小鸡"], ["🦆", "鸭"], ["🐨", "考拉"],
  ["🐭", "老鼠"], ["🐹", "仓鼠"], ["🦄", "独角兽"], ["🐑", "小羊"], ["🐘", "大象"], ["🦛", "河马"], ["🦔", "刺猬"], ["🐬", "海豚"],
  ["🐳", "鲸鱼"], ["🐙", "章鱼"], ["🦕", "恐龙"], ["🐲", "小龙"], ["🦥", "树懒"], ["🦦", "水獭"], ["🐿️", "松鼠"], ["🦝", "浣熊"],
];

/** Pastel felt colours behind each plush. */
export const FELT: readonly [name: string, hex: string][] = [
  ["奶油", "#ffe9b8"], ["蜜桃", "#ffc9b5"], ["樱花粉", "#ffc2d4"], ["薰衣草", "#d9c9ff"], ["天空蓝", "#bfdcff"], ["薄荷", "#bdeedd"],
  ["柠檬", "#f3f0a8"], ["焦糖", "#e8c39e"], ["云朵白", "#f1efe8"], ["珊瑚", "#ffb3a1"], ["青提", "#cfeeb0"], ["葡萄", "#c3b0e6"],
];

export interface Toy {
  emoji: string;
  /** e.g. "猫佐" */
  name: string;
  species: string;
  color: string;
  colorName: string;
}

/** Deterministic: the same word always meets the same plush, on every device. */
export function toyFor(id: string): Toy {
  const h = hashSeed(id);
  const [emoji, species] = SPECIES[h % SPECIES.length];
  const [colorName, color] = FELT[Math.floor(h / SPECIES.length) % FELT.length];
  return { emoji, species, name: `${species}佐`, color, colorName };
}

/** 0 not caught · 1 caught · 2 mastered · 3 caught today */
export type ToyState = 0 | 1 | 2 | 3;
