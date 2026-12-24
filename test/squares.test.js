import assert from "node:assert/strict";
import { test } from "node:test";
import { splitSquares } from "../src/lib/squares.js";

const draw = (...args) => splitSquares(...args).map((name) => ({ add: "+", del: "-", omit: "o" })[name] ?? ".").join("");

test("five squares cover a change, each side getting its share", () => {
  // GitHub draws "+++-." here: 3.39 and 1.61 squares, each rounded down.
  assert.equal(draw(2885, 1373), "+++--");
  assert.equal(draw(40, 12), "++++-");
  assert.equal(draw(1670, 2192), "++---");
  assert.equal(draw(10, 0), "+++++");
  // GitHub's fractions make this four.
  assert.equal(draw(0, 77), "-----");
  assert.equal(draw(999, 1), "+++++");
});

test("an even split gives the odd square to additions", () => {
  assert.equal(draw(50, 50), "+++--");
});

test("a change of five lines or fewer gets one square per line", () => {
  assert.equal(draw(2, 1), "++-..");
  assert.equal(draw(1, 1, 2), "+-oo.");
  assert.equal(draw(0, 0, 0), ".....");
});

test("left-out lines take their share of the squares", () => {
  assert.equal(draw(177, 169, 248), "++-oo");
  assert.equal(draw(41, 10, 28), "++-oo");
  assert.equal(draw(40, 20, 40), "++-oo");
  assert.equal(draw(0, 0, 248), "ooooo");
  assert.equal(draw(3, 0, 2000), "ooooo");
});

test("every split fills exactly five squares, and a side with no lines gets none", () => {
  for (let total = 6; total <= 60; total++) {
    for (let added = 0; added <= total; added++) {
      for (let deleted = 0; added + deleted <= total; deleted++) {
        const drawn = draw(added, deleted, total - added - deleted);
        assert.equal(drawn.length, 5);
        assert.ok(!drawn.includes("."), `${added} ${deleted} of ${total}: ${drawn}`);
        if (!added) assert.ok(!drawn.includes("+"), drawn);
        if (!deleted) assert.ok(!drawn.includes("-"), drawn);
        if (added + deleted === total) assert.ok(!drawn.includes("o"), drawn);
      }
    }
  }
});
