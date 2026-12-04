import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, WordRef } from "../../atlas/types";
import { candidates, findHeadword, normalizeWord } from "./lookup";

const words = ["apologise", "strategy", "stop", "teach", "wolf", "happy", "make", "tourist", "solid", "solid"];
const refs: WordRef[] = words.map((w, i) => ({ id: i === 9 ? "solid-yy" : w, word: w, zh: "", ipa: "", cefr: 0, topic: 0, media: 0, order: i }));
const atlas = { words: refs, byId: new Map(refs.map((r) => [r.id, r])) } as unknown as Atlas;

test("normalizeWord keeps single words only", () => {
  assert.equal(normalizeWord("  “Tourists,” "), "tourists");
  assert.equal(normalizeWord("don’t"), "don't");
  assert.equal(normalizeWord("well-known."), "well-known");
  assert.equal(normalizeWord("two words"), null);
  assert.equal(normalizeWord("1984"), null);
  assert.equal(normalizeWord(""), null);
});

test("inflected forms find their headword", () => {
  const id = (t: string) => findHeadword(atlas, t)?.id;
  assert.equal(id("tourists"), "tourist");
  assert.equal(id("strategies"), "strategy");
  assert.equal(id("stopped"), "stop");
  assert.equal(id("stopping"), "stop");
  assert.equal(id("apologised"), "apologise");
  assert.equal(id("apologising"), "apologise");
  assert.equal(id("taught"), "teach");
  assert.equal(id("wolves"), "wolf");
  assert.equal(id("happier"), "happy");
  assert.equal(id("made"), "make");
  assert.equal(id("Tourist's"), "tourist");
  assert.equal(id("unknownword"), undefined);
});

test("an exact match wins over a looser stem", () => {
  assert.ok(candidates("stopped")[0] === "stopped");
});

test("a word listed twice resolves to the entry the learner already has a card for", () => {
  assert.equal(findHeadword(atlas, "solid")?.id, "solid");
  assert.equal(findHeadword(atlas, "solid", (id) => id === "solid-yy")?.id, "solid-yy");
});
