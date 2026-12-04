import test from "node:test";
import assert from "node:assert/strict";
import { parseLocalDate, entryLabel, limitTodos, buildView, hostOf, shortcutFor, splitLead } from "../src/pausemodel.js";

const today = new Date(2026, 11, 4, 9, 0); // Fri Dec 4 2026, local

test("parseLocalDate is local, not UTC", () => {
  const d = parseLocalDate("2026-12-03");
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 3);
  assert.equal(parseLocalDate("nope"), null);
  assert.equal(parseLocalDate(undefined), null);
});

test("entryLabel: only yesterday is 'Last night'", () => {
  assert.equal(entryLabel("2026-12-03", today), "Last night (Thu, Dec 3) you wrote:");
  assert.equal(entryLabel("2026-12-04", today), "Today (Fri, Dec 4) you wrote:");
});

test("entryLabel: older entries say how long ago", () => {
  assert.equal(entryLabel("2026-12-02", today), "Two days ago (Wed, Dec 2) you wrote:");
  assert.equal(entryLabel("2026-11-30", today), "4 days ago (Mon, Nov 30) you wrote:");
  assert.equal(entryLabel("2026-11-28", today), "6 days ago (Sat, Nov 28) you wrote:");
  assert.equal(entryLabel("2026-11-27", today), "Last week (Fri, Nov 27) you wrote:");
  assert.equal(entryLabel("2026-11-21", today), "Last week (Sat, Nov 21) you wrote:");
  assert.equal(entryLabel("2026-11-20", today), "On Fri, Nov 20 you wrote:");
  assert.equal(entryLabel("2026-12-06", today), "On Sun, Dec 6 you wrote:"); // future date
});

test("entryLabel: month boundary yesterday", () => {
  const t = new Date(2026, 11, 1, 8, 0);
  assert.equal(entryLabel("2026-11-30", t), "Last night (Mon, Nov 30) you wrote:");
});

test("entryLabel: bad date gives plain label", () => {
  assert.equal(entryLabel("garbage", today), "You wrote:");
});

test("limitTodos", () => {
  assert.deepEqual(limitTodos(["a", "b"]), { shown: ["a", "b"], more: 0 });
  assert.deepEqual(limitTodos(["1", "2", "3", "4", "5"]), { shown: ["1", "2", "3", "4", "5"], more: 0 });
  assert.deepEqual(limitTodos(["1", "2", "3", "4", "5", "6", "7"]), { shown: ["1", "2", "3", "4", "5"], more: 2 });
  assert.deepEqual(limitTodos(undefined), { shown: [], more: 0 });
});

test("buildView: entry with text and todos", () => {
  const v = buildView({ date: "2026-12-03", text: "Good day.", todos: ["a", "b"] }, "FB", today);
  assert.deepEqual(v, { label: "Last night (Thu, Dec 3) you wrote:", text: "Good day.", fallback: null, todos: ["a", "b"], tasks: [false, false], more: 0 });
});

test("buildView: no entry / null -> fallback", () => {
  for (const e of [null, undefined]) {
    assert.deepEqual(buildView(e, "FB", today), { label: null, text: null, fallback: "FB", todos: [], tasks: [], more: 0 });
  }
});

test("buildView: empty text and no todos -> fallback", () => {
  const v = buildView({ date: "2026-12-03", text: "  ", todos: [] }, "FB", today);
  assert.equal(v.fallback, "FB");
  assert.equal(v.text, null);
});

test("buildView: todos only -> no fallback, shows todos", () => {
  const v = buildView({ date: "2026-12-03", text: "", todos: ["x"] }, "FB", today);
  assert.equal(v.fallback, null);
  assert.equal(v.text, null);
  assert.deepEqual(v.todos, ["x"]);
});

test("buildView: checkbox items become tasks", () => {
  const items = [{ text: "plain", checkbox: false }, { text: "task", checkbox: true }];
  const v = buildView({ date: "2026-12-03", text: "t", todos: ["plain", "task"], items }, "FB", today);
  assert.deepEqual(v.todos, ["plain", "task"]);
  assert.deepEqual(v.tasks, [false, true]);
});

test("buildView: truncates todos", () => {
  const v = buildView({ date: "2026-12-03", text: "t", todos: ["1", "2", "3", "4", "5", "6"] }, "FB", today);
  assert.equal(v.todos.length, 5);
  assert.equal(v.more, 1);
});

test("splitLead", () => {
  assert.deepEqual(splitLead("Lost the morning to X. Afternoon was good."), { lead: "Lost the morning to X.", rest: "Afternoon was good." });
  assert.deepEqual(splitLead("No punctuation at all"), { lead: "No punctuation at all", rest: "" });
  assert.deepEqual(splitLead("One sentence only."), { lead: "One sentence only.", rest: "" });
  assert.deepEqual(splitLead("First para no stop\n\nSecond. More."), { lead: "First para no stop", rest: "Second. More." });
  assert.deepEqual(splitLead("Really?! Yes."), { lead: "Really?!", rest: "Yes." });
  assert.deepEqual(splitLead(""), { lead: "", rest: "" });
});

test("shortcutFor", () => {
  assert.equal(shortcutFor({ key: "b" }), "back");
  assert.equal(shortcutFor({ key: "W" }), "walk");
  assert.equal(shortcutFor({ key: "l" }), "later");
  assert.equal(shortcutFor({ key: "e" }), "edit");
  assert.equal(shortcutFor({ key: "g" }), null); // no shortcut for go anyway
  assert.equal(shortcutFor({ key: "w", ctrlKey: true }), null); // Ctrl+W still closes the tab
  assert.equal(shortcutFor({ key: "e", metaKey: true }), null);
  assert.equal(shortcutFor({ key: "Enter" }), null);
  assert.equal(shortcutFor(undefined), null);
});

test("hostOf", () => {
  assert.equal(hostOf("https://x.com/search?q=a&f=live#top"), "x.com");
  assert.equal(hostOf("http://Old.Reddit.com:8080/r"), "old.reddit.com");
  assert.equal(hostOf(""), null);
  assert.equal(hostOf("javascript:alert(1)"), null);
  assert.equal(hostOf("chrome://newtab"), null);
  assert.equal(hostOf("not a url"), null);
});
