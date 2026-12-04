import test from "node:test";
import assert from "node:assert/strict";
import { isActive } from "../src/schedule.js";
const cfg = {days:[1,2,3,4,5], cutoff:"15:00"};
test("isActive", () => {
  assert.equal(isActive(new Date(2026,11,4,0,0), cfg), true);
  assert.equal(isActive(new Date(2026,11,4,14,59), cfg), true);
  assert.equal(isActive(new Date(2026,11,4,15,0), cfg), false);
  assert.equal(isActive(new Date(2026,11,5,9,0), cfg), false);
});
