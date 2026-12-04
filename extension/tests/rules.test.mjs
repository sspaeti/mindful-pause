import test from "node:test";
import assert from "node:assert/strict";
import { parseSites } from "../src/defaults.js";
import { entryRegex, matchEntry, buildRules, parseOriginalUrl, exitAction, tabsOnListedSites, navPauseEntry, swOrigins } from "../src/rules.js";
const x = {domain:"x.com",exact:false}, sub = {domain:"substack.com",exact:true};
test("entryRegex", () => {
  for (const u of ["https://x.com/","https://x.com","https://mobile.x.com/home","https://x.com/search?q=a&f=live#top"]) assert.match(u, new RegExp(entryRegex(x)));
  for (const u of ["https://notx.com/","https://x.com.evil.io/","https://evil.io/?r=https://x.com/"]) assert.doesNotMatch(u, new RegExp(entryRegex(x)));
  assert.match("https://www.substack.com/home", new RegExp(entryRegex(sub)));
  assert.match("https://substack.com/", new RegExp(entryRegex(sub)));
  assert.doesNotMatch("https://someone.substack.com/p/post", new RegExp(entryRegex(sub)));
});
test("matchEntry", () => {
  assert.deepEqual(matchEntry("old.reddit.com", parseSites("reddit.com")), {domain:"reddit.com",exact:false});
  assert.equal(matchEntry("linkedin.com.example", parseSites("linkedin.com")), null);
  assert.equal(matchEntry("someone.substack.com", parseSites("=substack.com")), null);
  assert.deepEqual(matchEntry("www.substack.com", parseSites("=substack.com")), {domain:"substack.com",exact:true});
});
test("buildRules", () => {
  assert.equal(buildRules(parseSites("x.com\nreddit.com"), {"x.com": 2000}, 1000, "abc").length, 1);
  assert.equal(buildRules(parseSites("x.com"), {"x.com": 500}, 1000, "abc").length, 1);
  assert.equal(buildRules(parseSites("x.com"), {}, 0, "abc")[0].action.redirect.regexSubstitution, "chrome-extension://abc/pause.html?u=\\0");
  const r = buildRules(parseSites("x.com\nreddit.com"), {"x.com": 2000}, 1000, "abc")[0];
  assert.equal(r.id, 2); assert.equal(r.priority, 1);
  assert.deepEqual(r.condition.resourceTypes, ["main_frame"]);
});
test("parseOriginalUrl", () => {
  assert.equal(parseOriginalUrl("chrome-extension://abc/pause.html?u=https://x.com/search?q=a&f=live#top"), "https://x.com/search?q=a&f=live#top");
});
test("exitAction", () => {
  assert.equal(exitAction(3), "close"); assert.equal(exitAction(2), "close"); assert.equal(exitAction(1), "newtab");
});
test("tabsOnListedSites", () => {
  const entries = parseSites("x.com\nreddit.com\n=substack.com");
  const tabs = [
    { id: 1, url: "https://x.com/home" },
    { id: 2, url: "https://www.x.com/" },
    { id: 3, url: "https://old.reddit.com/r/a" },
    { id: 4, url: "chrome-extension://abc/pause.html?u=https://x.com/" },
    { id: 5, url: "about:blank" },
    { id: 6, url: "", pendingUrl: "https://mobile.x.com/" },
    { id: 7, url: "https://someone.substack.com/p/x" },
    { id: 8, url: "https://notx.com/" },
    { id: 9 },
    { id: -1, url: "https://x.com/" },
    { id: 10, url: "file:///x.com" },
  ];
  assert.deepEqual(tabsOnListedSites(tabs, entries), [1, 2, 3]); // pendingUrl (6) never counts
  assert.deepEqual(tabsOnListedSites([], entries), []);
  assert.deepEqual(tabsOnListedSites(undefined, entries), []);
});
test("navPauseEntry", () => {
  const entries = parseSites("x.com\nreddit.com");
  const xe = { domain: "x.com", exact: false };
  assert.deepEqual(navPauseEntry("https://x.com/home", "chrome://newtab/", entries, {}, 1000), xe);
  assert.deepEqual(navPauseEntry("https://x.com/", "https://reddit.com/", entries, {}, 1000), xe); // other listed site
  assert.deepEqual(navPauseEntry("https://x.com/", "chrome-extension://abc/pause.html?u=https://x.com/", entries, {}, 1000), xe);
  assert.equal(navPauseEntry("https://x.com/", "https://x.com/home", entries, {}, 1000), null); // reload / in-site
  assert.equal(navPauseEntry("https://x.com/", "", entries, { "x.com": 2000 }, 1000), null); // allowed
  assert.deepEqual(navPauseEntry("https://x.com/", "", entries, { "x.com": 500 }, 1000), xe); // expired
  assert.equal(navPauseEntry("https://example.org/", "", entries, {}, 1000), null);
  assert.equal(navPauseEntry("chrome://settings/", "", entries, {}, 1000), null);
});
test("swOrigins skips allowed sites", () => {
  assert.deepEqual(swOrigins(parseSites("x.com\nreddit.com"), { "reddit.com": 2000 }, 1000), ["https://x.com", "https://www.x.com"]);
});
test("buildRules excludes tabs per site, omits key when none", () => {
  const tabs = [{ id: 3, url: "https://x.com/" }, { id: 4, url: "https://reddit.com/" }];
  const [rx, rr, rl] = buildRules(parseSites("x.com\nreddit.com\nlinkedin.com"), {}, 0, "abc", tabs);
  assert.deepEqual(rx.condition.excludedTabIds, [3]);
  assert.deepEqual(rr.condition.excludedTabIds, [4]);
  assert.ok(!("excludedTabIds" in rl.condition));
  assert.ok(!("excludedTabIds" in buildRules(parseSites("x.com"), {}, 0, "abc")[0].condition));
});
