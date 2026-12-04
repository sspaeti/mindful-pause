import { DEFAULTS, parseSites } from "./defaults.js";
import { parseOriginalUrl, matchEntry, exitAction } from "./rules.js";
import { buildView, hostOf, shortcutFor, splitLead } from "./pausemodel.js";

const HOST = "sh.ssp.mindful_pause";
const $ = (id) => document.getElementById(id);

// Native host call; never throws, resolves to null on any failure or after timeoutMs.
function native(msg, timeoutMs = 0) {
  return new Promise((resolve) => {
    let timer = null;
    if (timeoutMs > 0) timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      chrome.runtime.sendNativeMessage(HOST, msg, (res) => {
        void chrome.runtime.lastError; // swallow "host not found"
        if (timer) clearTimeout(timer);
        resolve(res ?? null);
      });
    } catch {
      if (timer) clearTimeout(timer);
      resolve(null);
    }
  });
}

async function loadSettings() {
  try {
    const s = await chrome.runtime.sendMessage({ type: "settings" });
    if (s && typeof s === "object") return { ...DEFAULTS, ...s };
  } catch { /* fall through */ }
  return { ...DEFAULTS };
}

// Idempotent: called once with the fallback at load, again when an entry arrives.
function render(view) {
  $("label").hidden = !view.text;
  $("text").hidden = !view.text;
  if (view.text) {
    $("label").textContent = view.label;
    const { lead, rest } = splitLead(view.text);
    const strong = document.createElement("strong");
    strong.className = "lead";
    strong.textContent = lead;
    $("text").replaceChildren(strong, rest); // lead is display:block
  }
  $("fallback").hidden = !view.fallback;
  $("fallback").textContent = view.fallback ?? "";
  $("reflection").hidden = !view.text && !view.fallback;

  const list = $("todo-list");
  list.replaceChildren();
  view.todos.forEach((t, i) => {
    const li = document.createElement("li");
    if (i === 0) li.classList.add("first");
    if (view.tasks[i]) {
      // Display only: ticking it here would not change the note.
      li.classList.add("task");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.disabled = true;
      box.setAttribute("aria-hidden", "true");
      li.append(box, t);
    } else {
      li.textContent = (i === 0 ? "▶ " : "") + t;
    }
    list.appendChild(li);
  });
  $("more").textContent = view.more > 0 ? `+${view.more} more` : "";
  $("more").hidden = !(view.more > 0);
  $("todos").hidden = !view.todos.length;
}

async function main() {
  const originalUrl = parseOriginalUrl(location.href);
  const hostname = hostOf(originalUrl);
  const settings = await loadSettings();
  let entry = null;

  $("heading").textContent = hostname ? `Before you go to ${hostname} …` : "Before you go …";
  $("later-text").textContent = `Later, after ${settings.cutoff}`;
  if (hostname) $("anyway").hidden = false;

  const log = (choice) => native({ type: "log", site: hostname ?? "", choice }, 500);

  // Close the pause tab; only when it's the window's last tab, show a new-tab
  // page instead so the window stays open.
  const leave = async () => {
    try {
      const own = await chrome.tabs.getCurrent();
      if (!own) throw new Error("no tab");
      const tabs = await chrome.tabs.query({ windowId: own.windowId });
      if (exitAction(tabs.length) === "close") await chrome.tabs.remove(own.id);
      else await chrome.tabs.update(own.id, { url: "chrome://newtab/" });
    } catch {
      window.close();
    }
  };

  $("back").addEventListener("click", async () => { await log("back"); await leave(); });
  $("later").addEventListener("click", async () => { await log("later"); await leave(); });
  $("walk").addEventListener("click", async () => {
    await log("walk");
    await native({ type: "walk_reminder", task: entry?.todos?.[0] ?? null }, 500);
    if (hostOf(settings.walkUrl)) location.replace(settings.walkUrl);
    else await leave();
  });
  $("anyway").addEventListener("click", async (ev) => {
    ev.preventDefault();
    $("error").hidden = true;
    try {
      log("anyway"); // fire-and-forget
      const m = matchEntry(hostname, parseSites(settings.sites));
      if (m) {
        const r = await chrome.runtime.sendMessage({ type: "allow", domain: m.domain });
        if (!r?.ok) throw new Error("allow failed");
      }
      location.replace(originalUrl);
    } catch {
      $("error").textContent = "Couldn't allow \u2014 try again";
      $("error").hidden = false;
    }
  });

  $("edit").addEventListener("click", async () => {
    $("error").hidden = true;
    const r = await native({ type: "open_note" }, 2000);
    if (!r?.ok) {
      $("error").textContent = "Couldn't open the note (is the helper installed?)";
      $("error").hidden = false;
    }
  });

  // Single-key shortcuts; "go anyway" deliberately has none.
  document.addEventListener("keydown", (ev) => {
    if (ev.repeat) return;
    const id = shortcutFor(ev);
    if (id) { ev.preventDefault(); $(id).click(); }
  });

  const refresh = async () => {
    const res = await native({ type: "get_reflection" }, 3000);
    if (res && res.ok && res.entry) {
      entry = res.entry;
      render(buildView(entry, settings.fallback, new Date()));
    }
  };
  // Back from editing the note: show the new version.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("focus", () => { refresh(); });

  // Fallback right away; the entry replaces it if the host answers in time.
  render(buildView(null, settings.fallback, new Date()));
  await refresh();
}

main();
