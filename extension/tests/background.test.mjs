import { test } from "node:test";
import assert from "node:assert/strict";

const store = { local: {}, session: {} };
let session = [];
let dynamic = [{ id: 1, priority: 1, condition: {}, action: { type: "block" } }]; // leftover from 0.1.0
let tabs = [];
const listeners = {};
let updateCalls = 0;
let order = [];
let messageListener;
let alarmCreates = [];
let sessionDelay = 0;
const area = (n) => ({
  get: async (k) => (n === "session" && sessionDelay && await new Promise((r) => setTimeout(r, sessionDelay)), k in store[n] ? { [k]: store[n][k] } : {}),
  set: async (o) => { Object.assign(store[n], o); },
});
const ev = (name) => ({ addListener(f) { if (name) listeners[name] = f; } });
let tabUpdates = [];
let purged = [];
globalThis.chrome = {
  runtime: {
    id: "testid", getURL: (p) => "chrome-extension://testid/" + p,
    onInstalled: ev("installed"), onStartup: ev(), onMessage: { addListener: (f) => { messageListener = f; } },
  },
  storage: { local: area("local"), session: area("session"), onChanged: ev() },
  tabs: {
    query: async () => tabs,
    get: async (id) => { const t = tabs.find((x) => x.id === id); if (!t) throw new Error("no tab"); return t; },
    update: async (id, o) => { tabUpdates.push([id, o.url]); },
    onUpdated: ev("tabUpdated"), onRemoved: ev("tabRemoved"), onReplaced: ev("tabReplaced"),
  },
  webNavigation: { onBeforeNavigate: ev("beforeNavigate"), onCommitted: ev("committed") },
  browsingData: { remove: async (opts, types) => { purged.push([opts.origins, types]); } },
  alarms: { create: (name, o) => { alarmCreates.push([name, o]); }, onAlarm: ev() },
  declarativeNetRequest: {
    getSessionRules: async () => session,
    updateSessionRules: async ({ removeRuleIds, addRules }) => {
      updateCalls++; order.push("update");
      session = session.filter((r) => !removeRuleIds.includes(r.id)).concat(addRules);
    },
    getDynamicRules: async () => dynamic,
    updateDynamicRules: async ({ removeRuleIds, addRules = [] }) => {
      dynamic = dynamic.filter((r) => !removeRuleIds.includes(r.id)).concat(addRules);
    },
  },
};

const { rebuild, clock, clearDynamicRules, onBeforeNavigate, onCommitted } = await import("../src/background.js");
const send = (msg) => new Promise((res) => {
  const r = messageListener(msg, {}, res);
  assert.equal(r, true);
});

test("weekday before cutoff installs 5 rules", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0); // Mon
  await rebuild();
  assert.equal(session.length, 5);
});

test("unchanged rule set does not call updateSessionRules", async () => {
  const before = updateCalls;
  await rebuild();
  assert.equal(updateCalls, before);
});

test("allow resolves only after update and excludes domain", async () => {
  order = [];
  const res = await send({ type: "allow", domain: "x.com" });
  order.push("resolved");
  assert.deepEqual(res, { ok: true });
  assert.deepEqual(order, ["update", "resolved"]);
  assert.equal(session.length, 4);
  assert.ok(!session.some((r) => r.id === 1)); // id 1 = x.com (first default site)
});

test("settings message returns merged settings", async () => {
  const s = await send({ type: "settings" });
  assert.equal(s.cutoff, "15:00");
});

test("after cutoff installs 0 rules", async () => {
  clock.now = () => new Date(2026, 11, 7, 15, 0);
  await rebuild();
  assert.equal(session.length, 0);
});

test("alarm created on module load", () => {
  assert.deepEqual(alarmCreates[0], ["tick", { periodInMinutes: 1 }]);
});

test("tick rebuild interleaved with allow keeps the allowance", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  store.session = {};
  await rebuild();
  assert.equal(session.length, 5);
  sessionDelay = 20;
  const tick = rebuild(); // reads old allowances slowly
  const allow = send({ type: "allow", domain: "x.com" });
  const [, res] = await Promise.all([tick, allow]);
  sessionDelay = 0;
  assert.deepEqual(res, { ok: true });
  assert.ok(store.session.allowances["x.com"] > clock.now().getTime());
  assert.ok(!session.some((r) => r.id === 1));
});

test("tabs already on a listed site are excluded from that site's rule only", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  store.session = {};
  tabs = [
    { id: 5, url: "https://x.com/home" },
    { id: 6, url: "https://old.reddit.com/" },
    { id: 7, url: "chrome-extension://testid/pause.html?u=https://x.com/" },
    { id: 8, url: "https://example.org/" },
  ];
  await listeners.tabUpdated(5, { url: "https://x.com/home" });
  await rebuild(); // wait for the serialized chain
  const byId = Object.fromEntries(session.map((r) => [r.id, r]));
  assert.equal(session.length, 5);
  assert.deepEqual(byId[1].condition.excludedTabIds, [5]); // x.com
  assert.deepEqual(byId[4].condition.excludedTabIds, [6]); // reddit.com
  assert.ok(!("excludedTabIds" in byId[2].condition)); // linkedin: none
});

test("tab removed drops its exclusion", async () => {
  tabs = [];
  listeners.tabRemoved(5, {});
  await rebuild();
  assert.ok(session.every((r) => !("excludedTabIds" in r.condition)));
});

test("tab update rebuilds only when the url changed", async () => {
  const tick = () => new Promise((r) => setTimeout(r, 30));
  tabs = [{ id: 9, url: "https://x.com/" }];
  listeners.tabUpdated(9, { status: "complete" });
  await tick();
  assert.ok(!session.some((r) => r.condition.excludedTabIds));
  listeners.tabUpdated(9, { url: "https://x.com/" });
  await tick();
  assert.deepEqual(session.find((r) => r.id === 1).condition.excludedTabIds, [9]);
  tabs = [];
  await rebuild();
});

test("fallback pauses a service-worker navigation (x.com) and drops its worker", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  store.session = {};
  tabs = [{ id: 20, url: "chrome://newtab/" }];
  tabUpdates = []; purged = [];
  await onBeforeNavigate({ tabId: 20, frameId: 0, url: "https://x.com/home" });
  assert.deepEqual(tabUpdates, [[20, "chrome-extension://testid/pause.html?u=https://x.com/home"]]);
  assert.deepEqual(purged, [[["https://x.com"], { serviceWorkers: true }]]);
});

test("fallback leaves alone: subframes, tabs already on the site, rule-caught, allowed, after cutoff", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  tabs = [
    { id: 21, url: "https://x.com/home" },
    { id: 22, url: "chrome://newtab/", pendingUrl: "chrome-extension://testid/pause.html?u=https://x.com/" },
    { id: 23, url: "chrome://newtab/" },
  ];
  tabUpdates = [];
  await onBeforeNavigate({ tabId: 23, frameId: 1, url: "https://x.com/" });
  await onBeforeNavigate({ tabId: 21, frameId: 0, url: "https://x.com/explore" });
  await onBeforeNavigate({ tabId: 22, frameId: 0, url: "https://x.com/" });
  await onBeforeNavigate({ tabId: 99, frameId: 0, url: "https://x.com/" }); // unknown tab
  await onBeforeNavigate({ tabId: 23, frameId: 0, url: "https://example.org/" });
  store.session = { allowances: { "x.com": clock.now().getTime() + 60000 } };
  await onBeforeNavigate({ tabId: 23, frameId: 0, url: "https://x.com/" });
  store.session = {};
  clock.now = () => new Date(2026, 11, 7, 15, 0);
  await onBeforeNavigate({ tabId: 23, frameId: 0, url: "https://x.com/" });
  assert.deepEqual(tabUpdates, []);
  tabs = [];
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  await rebuild();
});

test("redirect from a short link onto a listed site is paused after commit", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  store.session = {};
  tabs = [{ id: 30, url: "chrome://newtab/" }];
  tabUpdates = [];
  await onBeforeNavigate({ tabId: 30, frameId: 0, url: "https://tw.example/" }); // not listed
  assert.deepEqual(tabUpdates, []);
  await onCommitted({ tabId: 30, frameId: 0, url: "https://x.com/someone", transitionQualifiers: ["server_redirect"] });
  assert.deepEqual(tabUpdates, [[30, "chrome-extension://testid/pause.html?u=https://x.com/someone"]]);
});

test("commit fallback ignores plain loads, unknown origin, and tabs already on the site", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  tabUpdates = [];
  await onCommitted({ tabId: 31, frameId: 0, url: "https://x.com/", transitionQualifiers: ["server_redirect"] }); // no onBeforeNavigate seen
  tabs = [{ id: 32, url: "https://x.com/home" }];
  await onBeforeNavigate({ tabId: 32, frameId: 0, url: "https://x.com/i/flow" });
  await onCommitted({ tabId: 32, frameId: 0, url: "https://x.com/home", transitionQualifiers: ["server_redirect"] });
  tabs = [{ id: 33, url: "chrome://newtab/" }];
  await onBeforeNavigate({ tabId: 33, frameId: 0, url: "https://example.org/" });
  await onCommitted({ tabId: 33, frameId: 0, url: "https://example.org/", transitionQualifiers: [] });
  assert.deepEqual(tabUpdates, []);
  tabs = [];
});

test("rebuild records status and purges listed service workers at most every 10 min", async () => {
  clock.now = () => new Date(2026, 11, 7, 9, 0);
  store.session = {};
  purged = [];
  await rebuild();
  assert.equal(store.session.status.active, true);
  assert.equal(store.session.status.rules, 5);
  assert.equal(purged.length, 1);
  assert.ok(purged[0][0].includes("https://x.com") && purged[0][0].includes("https://www.linkedin.com"));
  clock.now = () => new Date(2026, 11, 7, 9, 5);
  await rebuild();
  assert.equal(purged.length, 1);
  clock.now = () => new Date(2026, 11, 7, 9, 11);
  await rebuild();
  assert.equal(purged.length, 2);
  clock.now = () => new Date(2026, 11, 7, 15, 0);
  await rebuild();
  assert.equal(store.session.status.active, false);
  assert.equal(purged.length, 2);
});

test("clearDynamicRules removes leftover dynamic rules", async () => {
  dynamic = [{ id: 1 }, { id: 3 }];
  await clearDynamicRules();
  assert.deepEqual(dynamic, []);
});
