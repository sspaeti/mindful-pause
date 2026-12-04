import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, parseSites } from "../src/defaults.js";

test("parseSites normalizes, dedupes, handles exact", () => {
  assert.deepEqual(parseSites("X.com\n\n# c\n=substack.com\nhttps://www.LinkedIn.com/feed\nx.com"),
    [{domain:"x.com",exact:false},{domain:"substack.com",exact:true},{domain:"linkedin.com",exact:false}]);
});
test("DEFAULTS", () => {
  assert.equal(DEFAULTS.cutoff, "15:00");
  assert.equal(DEFAULTS.allowMinutes, 15);
  assert.deepEqual(DEFAULTS.days, [1,2,3,4,5]);
  assert.equal(parseSites(DEFAULTS.sites).length, 5);
});
