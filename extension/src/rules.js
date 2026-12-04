const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function entryRegex({ domain, exact }) {
  const prefix = exact ? "(www\\.)?" : "([^/?#]+\\.)?";
  return `^https?://${prefix}${escapeRe(domain)}(?::\\d+)?(?:[/?#].*)?$`;
}

export function matchEntry(hostname, entries) {
  const h = hostname.toLowerCase();
  for (const e of entries) {
    if (h === e.domain) return e;
    if (e.exact ? h === "www." + e.domain : h.endsWith("." + e.domain)) return e;
  }
  return null;
}

// Listed entry for an http(s) URL, or null.
function entryForUrl(url, entries) {
  let u;
  try { u = new URL(url || ""); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  return matchEntry(u.hostname, entries);
}

// Ids of tabs whose committed URL is on a listed site. A pending navigation
// does not count, so a new tab heading to a listed site is never excluded.
// Non-http(s) tabs (incl. our own pause page) never match.
export function tabsOnListedSites(tabs, entries) {
  const ids = [];
  for (const t of tabs ?? []) {
    if (typeof t?.id !== "number" || t.id < 0) continue;
    if (entryForUrl(t.url, entries)) ids.push(t.id);
  }
  return ids.sort((a, b) => a - b);
}

// Fallback check for navigations the redirect rules can't see (pages served
// from a site's service worker cache, e.g. x.com). Returns the entry to pause
// for, or null: not listed, currently allowed, or the tab already shows that
// site (reloads and in-site navigation are left alone).
export function navPauseEntry(targetUrl, currentTabUrl, entries, allowances, nowMs) {
  const e = entryForUrl(targetUrl, entries);
  if (!e) return null;
  if ((allowances?.[e.domain] ?? 0) > nowMs) return null;
  if (entryForUrl(currentTabUrl, [e])) return null;
  return e;
}


// `openTabs`: tabs from chrome.tabs.query({}). Each rule skips the tabs that
// already show its own site, so reloads, session restore and discarded-tab
// reactivation never redirect them; navigating such a tab to another listed
// site is still paused.
export function buildRules(entries, allowances, nowMs, extId, openTabs = []) {
  const rules = [];
  entries.forEach((e, i) => {
    if ((allowances?.[e.domain] ?? 0) > nowMs) return;
    const condition = { regexFilter: entryRegex(e), resourceTypes: ["main_frame"] };
    const excludedTabIds = tabsOnListedSites(openTabs, [e]);
    if (excludedTabIds.length) condition.excludedTabIds = excludedTabIds;
    rules.push({
      id: i + 1,
      priority: 1,
      condition,
      action: {
        type: "redirect",
        redirect: { regexSubstitution: "chrome-extension://" + extId + "/pause.html?u=\\0" },
      },
    });
  });
  return rules;
}

export function parseOriginalUrl(pageHref) {
  const i = pageHref.indexOf("?u=");
  return i < 0 ? "" : pageHref.slice(i + 3);
}

// https origins (bare + www) of listed sites not currently allowed.
export function swOrigins(entries, allowances, nowMs) {
  const out = [];
  for (const e of entries) {
    if ((allowances?.[e.domain] ?? 0) > nowMs) continue;
    out.push("https://" + e.domain, "https://www." + e.domain);
  }
  return out;
}

// Leaving the pause page closes its tab, unless it's the window's only tab.
export function exitAction(tabsInWindow) {
  return tabsInWindow > 1 ? "close" : "newtab";
}
