import assert from "node:assert/strict";
import { test } from "node:test";
import { splitSquares } from "../src/lib/squares.js";

const draw = (...args) => splitSquares(...args).map((name) => ({ add: "+", del: "-" })[name] ?? ".").join("");

test("splits a change the way GitHub does", () => {
  assert.equal(draw(40, 12, 52), "+++-.");
  assert.equal(draw(1670, 2192, 3862), "++--.");
  assert.equal(draw(2, 1, 3), "++-..");
  assert.equal(draw(10, 0, 10), "+++++");
  // GitHub's rounding gives four here, not five.
  assert.equal(draw(0, 77, 77), "----.");
});

test("left-out lines are grey", () => {
  assert.equal(draw(40, 20, 100), "++-..");
  assert.equal(draw(1, 1, 4), "+-...");
  assert.equal(draw(0, 0, 248), ".....");
});
