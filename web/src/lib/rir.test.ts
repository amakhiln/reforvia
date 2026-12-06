import { test } from "node:test";
import assert from "node:assert/strict";
import { RIR_CHOICES, rirLabel, toggleRir, withRir } from "./rir.ts";

test("the choices run from none left to four or more", () => {
  assert.deepEqual(RIR_CHOICES, [0, 1, 2, 3, 4]);
  assert.deepEqual(RIR_CHOICES.map(rirLabel), ["0", "1", "2", "3", "4+"]);
});

test("tapping the chosen number clears it", () => {
  assert.equal(toggleRir(null, 2), 2);
  assert.equal(toggleRir(2, 3), 3);
  assert.equal(toggleRir(2, 2), null);
  assert.equal(toggleRir(0, 0), null); // zero is a real answer, not "empty"
});

test("last time's note carries each set's reps left", () => {
  assert.equal(withRir("60×10", 2), "60×10 (RIR 2)");
  assert.equal(withRir("60×10", 0), "60×10 (RIR 0)");
  assert.equal(withRir("60×10", 4), "60×10 (RIR 4+)");
  assert.equal(withRir("60×10", 7), "60×10 (RIR 4+)"); // a larger stored value reads as 4+
  assert.equal(withRir("60×10", null), "60×10");
  assert.equal(withRir("60×10", undefined), "60×10");
});
