import assert from "node:assert/strict";
import { test } from "node:test";
import { dueIds } from "../../store/session";
import { emptyProgress } from "../../store/store";
import { withBridgedCard } from "./bridge";

const now = Date.UTC(2026, 11, 3, 12);

test("a marked word becomes a learning FSRS card that is due right away", () => {
  const { progress, result } = withBridgedCard(emptyProgress("t"), "tourist", now, 0.9);
  assert.equal(result, "added");
  const c = progress.cards.tourist;
  assert.equal(c.due, now);
  assert.equal(c.seen, now);
  assert.equal(c.reps, 1);
  assert.notEqual(c.st, 2, "it is not treated as already known");
  assert.deepEqual(dueIds(progress, now), ["tourist"], "it shows up in today's reviews");
});

test("a word that already has a card keeps its schedule", () => {
  const first = withBridgedCard(emptyProgress("t"), "tourist", now, 0.9).progress;
  const again = withBridgedCard(first, "tourist", now + 86_400_000, 0.9);
  assert.equal(again.result, "exists");
  assert.equal(again.progress, first, "same object: nothing was rewritten");
});

test("bridging leaves other progress untouched", () => {
  const p = { ...emptyProgress("t"), bookmarks: ["x"], mistakes: ["y"] };
  const { progress } = withBridgedCard(p, "tourist", now, 0.9);
  assert.deepEqual(progress.bookmarks, ["x"]);
  assert.deepEqual(progress.mistakes, ["y"]);
  assert.deepEqual(progress.days, {});
});
