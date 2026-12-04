import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitize } from "./storage";

test("sanitize drops malformed books and notes but keeps good ones", () => {
  const s = sanitize({
    fontSize: 500,
    books: [
      { id: "a", title: "Good", author: "Me", addedAt: 1, startedOn: "2026-12-03", spineCount: 4, chapters: [{ label: "One", spine: 1, words: 10 }, { label: "bad" }], rule: { mode: "words", perDay: 2000 }, position: { cfi: "epubcfi(/6/4)", pct: 250, at: 5 } },
      { id: "b", title: "No date", startedOn: "yesterday" },
      "junk",
    ],
    notes: [{ id: "n1", bookId: "a", word: "tourist", atlasId: "tourist", context: "c", cfi: "x", at: 1 }, { id: "", word: "x" }, null],
  });
  assert.equal(s.fontSize, 19, "out-of-range font size falls back");
  assert.equal(s.books.length, 1);
  assert.deepEqual(s.books[0].chapters, [{ label: "One", spine: 1, words: 10 }]);
  assert.equal(s.books[0].position?.pct, 100, "percent is clamped");
  assert.deepEqual(s.books[0].rule, { mode: "words", perDay: 2000 });
  assert.equal(s.notes.length, 1);
});

test("sanitize survives anything", () => {
  for (const v of [null, undefined, 5, "x", [], { books: "no", notes: 3 }]) assert.deepEqual(sanitize(v).books, []);
});
