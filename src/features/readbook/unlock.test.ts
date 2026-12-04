import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveChapters, chapterWords, resolveSpine } from "./chapters";
import type { Chapter } from "./types";
import { addDays, chapterOfSpine, daysBetween, lockSpineIndex, unlockedChapters } from "./unlock";

const chapters = (n: number, words = 1000): Chapter[] => Array.from({ length: n }, (_, i) => ({ label: `Chapter ${i + 1}`, spine: i + 2, words }));

test("day arithmetic works on local date keys, across month and year ends", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-03"), 2);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("chapters mode: N chapters per day, starting with one day's worth on day 1", () => {
  const c = chapters(10);
  const rule = { mode: "chapters", perDay: 2 } as const;
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-03"), 2);
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-04"), 4);
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-07"), 10);
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2027-03-01"), 10, "never more than the book has");
});

test("a clock set before the start date does not lock the first chapters", () => {
  assert.equal(unlockedChapters(chapters(10), { mode: "chapters", perDay: 3 }, "2026-12-03", "2026-12-01"), 3);
});

test("words mode: the next chapter opens only if it fits the budget, but one chapter is always open", () => {
  const c: Chapter[] = [4000, 1000, 1000, 3000].map((words, i) => ({ label: `c${i}`, spine: i, words }));
  const rule = { mode: "words", perDay: 2000 } as const;
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-03"), 1, "first chapter alone exceeds the budget");
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-04"), 1, "4000 words allowed: chapter 1 fills it");
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-05"), 3, "6000 words allowed: chapters 1-3 (6000)");
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-06"), 3, "8000 allowed: the 3000-word chapter would make 9000");
  assert.equal(unlockedChapters(c, rule, "2026-12-03", "2026-12-07"), 4, "10000 allowed: everything fits");
});

test("words mode without word counts behaves like chapters mode", () => {
  const c: Chapter[] = [0, 1, 2, 3].map((i) => ({ label: `c${i}`, spine: i }));
  assert.equal(unlockedChapters(c, { mode: "words", perDay: 2 }, "2026-12-03", "2026-12-03"), 2);
});

test("an empty chapter list unlocks nothing and locks nothing", () => {
  assert.equal(unlockedChapters([], { mode: "chapters", perDay: 2 }, "2026-12-03", "2026-12-03"), 0);
  assert.equal(lockSpineIndex([], 0, 12), 12);
});

test("lock boundary is the first spine item of the first locked chapter", () => {
  const c = chapters(5); // chapters start at spine 2..6; spine 0-1 is front matter
  assert.equal(lockSpineIndex(c, 2, 8), 4);
  assert.equal(lockSpineIndex(c, 5, 8), 8, "everything unlocked");
  assert.equal(chapterOfSpine(c, 0), -1);
  assert.equal(chapterOfSpine(c, 2), 0);
  assert.equal(chapterOfSpine(c, 5), 3);
  assert.equal(chapterOfSpine(c, 99), 4);
});

test("TOC hrefs resolve to spine items even when paths are relative to different folders", () => {
  const hrefs = ["cover.xhtml", "text/ch1.xhtml", "text/ch2.xhtml", "text/my%20ch3.xhtml"];
  assert.equal(resolveSpine(hrefs, "text/ch1.xhtml#start"), 1);
  assert.equal(resolveSpine(hrefs, "ch2.xhtml"), 2);
  assert.equal(resolveSpine(hrefs, "../text/ch2.xhtml".replace("../", "")), 2);
  assert.equal(resolveSpine(hrefs, "text/my ch3.xhtml"), 3);
  assert.equal(resolveSpine(hrefs, "missing.xhtml"), undefined);
});

test("deriveChapters dedupes anchors in one file, sorts by spine, and falls back to the spine", () => {
  const spineOf = (h: string) => ({ a: 3, b: 1, c: 1 })[h as "a"];
  const got = deriveChapters([{ label: " Three ", href: "a#x" }, { label: "One", href: "b" }, { label: "One again", href: "c#y" }], spineOf, 5);
  assert.deepEqual(got.map((c) => [c.label, c.spine]), [["One", 1], ["Three", 3]]);
  const fallback = deriveChapters([], () => undefined, 3);
  assert.deepEqual(fallback.map((c) => c.spine), [0, 1, 2]);
});

test("a TOC made of a few Part headings is flattened to the chapters inside", () => {
  const spineOf = (h: string) => Number(h.slice(1));
  const toc = [
    { label: "Part I", href: "p0", subitems: [{ label: "Ch 1", href: "p1" }, { label: "Ch 2", href: "p2" }] },
    { label: "Part II", href: "p3", subitems: [{ label: "Ch 3", href: "p4" }] },
  ];
  assert.deepEqual(deriveChapters(toc, spineOf, 6).map((c) => c.label), ["Ch 1", "Ch 2", "Ch 3"]);
});

test("chapterWords sums every spine item up to the next chapter and skips front matter", () => {
  const c: Chapter[] = [{ label: "a", spine: 1 }, { label: "b", spine: 3 }];
  assert.deepEqual(chapterWords(c, [50, 10, 20, 30, 40]).map((x) => x.words), [30, 70]);
});
