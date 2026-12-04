import assert from "node:assert/strict";
import test from "node:test";
import { FELT, SPECIES, toyFor } from "./data.ts";

test("toyFor is deterministic and named 佐", () => {
  const a = toyFor("abandon");
  assert.deepEqual(a, toyFor("abandon"));
  assert.ok(a.name.endsWith("佐"));
  assert.equal(a.name, `${a.species}佐`);
});

test("toys spread across all species and colours", () => {
  const sp = new Set<string>();
  const col = new Set<string>();
  for (let i = 0; i < 3000; i++) {
    const t = toyFor(`word-${i}`);
    sp.add(t.emoji);
    col.add(t.color);
  }
  assert.equal(sp.size, SPECIES.length);
  assert.equal(col.size, FELT.length);
});
