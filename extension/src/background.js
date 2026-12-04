import { DEFAULTS, parseSites } from "./defaults.js";
import { isActive } from "./schedule.js";
import { buildRules, navPauseEntry, swOrigins } from "./rules.js";

// Overridable clock (tests).
export const clock = { now: () => new Date() };

async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULTS, ...(settings ?? {}) };
}

async function getAllowances() {
  const { allowances } = await chrome.storage.session.get("allowances");
  return allowances ?? {};
}

// Stable stringify so key order from the browser does not cause false diffs.
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") {
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

async function doRebuild(mutate) {
  const settings = await getSettings();
  const now = clock.now();
  const nowMs = now.getTime();

  const stored = await getAllowances();
  const allowances = {};
  for (const [d, exp] of Object.entries(stored)) if (exp > nowMs) allowances[d] = exp;
  if (mutate) mutate(allowances, settings, nowMs);
  if (stable(allowances) !== stable(stored)) {
    await chrome.storage.session.set({ allowances });
  }

  const active = isActive(now, settings);
  let rules = [];
  if (active) {
    const entries = parseSites(settings.sites);
    // Tabs already showing a listed site are excluded from that site's rule.
    const tabs = await chrome.tabs.query({});
    rules = buildRules(entries, allowances, nowMs, chrome.runtime.id, tabs);
    await purgeServiceWorkers(entries, allowances, nowMs);
  }

  // Session rules: gone after a browser restart, so restored tabs load
  // before this worker installs anything.
  const existing = await chrome.declarativeNetRequest.getSessionRules();
  if (stable(existing) !== stable(rules)) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: existing.map((r) => r.id),
      addRules: rules,
    });
  }
  await chrome.storage.session.set({ status: { at: nowMs, active, rules: rules.length, error: null } });
}

// Listed sites with a service worker (x.com, Reddit, Substack) answer page
// loads from cache, which the rules never see; a cached 301 from a short link
// can land there too. While active, drop those workers every 10 minutes so
// loads hit the network. Allowed sites are left alone. Logins and drafts stay.
const PURGE_EVERY_MS = 10 * 60000;
async function purgeServiceWorkers(entries, allowances, nowMs) {
  const { lastPurge = 0 } = await chrome.storage.session.get("lastPurge");
  if (nowMs - lastPurge < PURGE_EVERY_MS) return;
  const origins = swOrigins(entries, allowances, nowMs);
  if (!origins.length) return;
  try {
    await chrome.browsingData.remove({ origins }, { serviceWorkers: true });
    await chrome.storage.session.set({ lastPurge: nowMs });
  } catch { /* best effort */ }
}

// Serialize rebuilds so concurrent triggers cannot interleave.
let chain = Promise.resolve();
// `mutate(allowances, settings, nowMs)` runs inside the serialized step so
// allowance read-modify-write cannot race with other rebuilds.
export function rebuild(mutate) {
  const run = chain.then(() => doRebuild(mutate)).catch(async (e) => {
    // Visible on the options page; rethrown so callers (allow) still fail.
    try { await chrome.storage.session.set({ status: { at: clock.now().getTime(), error: String(e) } }); } catch { /* ignore */ }
    throw e;
  });
  chain = run.catch(() => {});
  return run;
}

function ensureAlarm() {
  chrome.alarms.create("tick", { periodInMinutes: 1 });
}

// Top level: runs on every worker start, incl. re-enable (no install/startup event).
ensureAlarm();
rebuild();

// Versions before 0.1.1 used dynamic rules, which persist across restarts
// and would redirect restored tabs. Remove any leftovers once.
export async function clearDynamicRules() {
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  if (old.length) {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id) });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
  clearDynamicRules().catch(() => {});
  rebuild();
});
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); rebuild(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "tick") rebuild(); });
// Keep per-tab exclusions current; unchanged rule sets skip the update.
chrome.tabs.onUpdated.addListener((_id, changeInfo) => { if (changeInfo.url) rebuild(); });
chrome.tabs.onRemoved.addListener(() => { rebuild(); });
chrome.tabs.onReplaced.addListener(() => { rebuild(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) rebuild();
});

// Fallbacks for navigations the redirect rules never see: sites with a
// service worker (x.com) answer from cache without a network request.
async function pauseTab(tabId, url) {
  const pauseBase = chrome.runtime.getURL("pause.html");
  await chrome.tabs.update(tabId, { url: pauseBase + "?u=" + url });
  // Drop the site's service worker so later visits hit the network and the
  // redirect rule (no flash). Cookies, logins and drafts are untouched.
  try {
    await chrome.browsingData.remove({ origins: [new URL(url).origin] }, { serviceWorkers: true });
  } catch { /* best effort */ }
}

// Page each tab showed when its current navigation started; used when a
// redirect (e.g. a short link's 301) lands on a listed site.
const navFrom = new Map();

// Before a navigation starts (typed URL, link): pause it if it targets a listed site.
export async function onBeforeNavigate({ tabId, frameId, url }) {
  if (frameId !== 0 || tabId < 0) return;
  let tab;
  try { tab = await chrome.tabs.get(tabId); } catch { return; } // e.g. prerender
  navFrom.set(tabId, tab.url ?? "");
  const settings = await getSettings();
  const now = clock.now();
  if (!isActive(now, settings)) return;
  const pauseBase = chrome.runtime.getURL("pause.html");
  if ((tab.pendingUrl ?? "").startsWith(pauseBase)) return; // rule already caught it
  const entry = navPauseEntry(url, tab.url, parseSites(settings.sites), await getAllowances(), now.getTime());
  if (entry) await pauseTab(tabId, url);
}

// After a redirect committed on a listed site (rule and first check both
// missed it): pause, unless the tab already showed that site.
export async function onCommitted({ tabId, frameId, url, transitionQualifiers }) {
  if (frameId !== 0 || tabId < 0) return;
  const from = navFrom.get(tabId);
  navFrom.delete(tabId);
  const q = transitionQualifiers ?? [];
  if (from === undefined || !(q.includes("server_redirect") || q.includes("client_redirect"))) return;
  const settings = await getSettings();
  const now = clock.now();
  if (!isActive(now, settings)) return;
  const entry = navPauseEntry(url, from, parseSites(settings.sites), await getAllowances(), now.getTime());
  if (entry) await pauseTab(tabId, url);
}
chrome.webNavigation.onBeforeNavigate.addListener((d) => { onBeforeNavigate(d).catch(() => {}); });
chrome.webNavigation.onCommitted.addListener((d) => { onCommitted(d).catch(() => {}); });
chrome.tabs.onRemoved.addListener((id) => { navFrom.delete(id); });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "allow" && typeof msg.domain === "string") {
    (async () => {
      await rebuild((allowances, settings, nowMs) => {
        allowances[msg.domain] = nowMs + settings.allowMinutes * 60000;
      });
      sendResponse({ ok: true });
    })().catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "settings") {
    getSettings().then(sendResponse, () => sendResponse({ ...DEFAULTS }));
    return true;
  }
  return false;
});
