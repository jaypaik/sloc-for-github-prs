import assert from "node:assert/strict";
import { test } from "node:test";
import { splitSquares } from "../src/lib/squares.js";

const draw = (...args) => splitSquares(...args).map((name) => ({ add: "+", del: "-", omit: "o" })[name] ?? ".").join("");

test("splits a change the way GitHub does", () => {
  assert.equal(draw(2885, 1373), "+++-.");
  assert.equal(draw(40, 12), "+++-.");
  assert.equal(draw(1670, 2192), "++--.");
  assert.equal(draw(2, 1), "++-..");
  assert.equal(draw(10, 0), "+++++");
  // GitHub's rounding gives four here, not five.
  assert.equal(draw(0, 77), "----.");
});

test("when lines are left out, the rest of the squares are theirs", () => {
  assert.equal(draw(40, 20, 40), "++-oo");
  assert.equal(draw(177, 169, 248), "+-ooo");
  assert.equal(draw(1, 1, 2), "+-ooo");
  assert.equal(draw(0, 0, 248), "ooooo");
});
