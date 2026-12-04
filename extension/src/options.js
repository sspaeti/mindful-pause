import { DEFAULTS } from "./defaults.js";

const $ = (id) => document.getElementById(id);
const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayBoxes = [];

NAMES.forEach((name, i) => {
  const l = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.value = String(i);
  l.append(cb, " " + name);
  $("days").appendChild(l);
  dayBoxes.push(cb);
});

function fill(s) {
  $("sites").value = s.sites;
  dayBoxes.forEach((cb, i) => { cb.checked = s.days.includes(i); });
  $("cutoff").value = s.cutoff;
  $("allow").value = s.allowMinutes;
  $("fallback").value = s.fallback;
  $("walk-url").value = s.walkUrl;
}

async function load() {
  const { settings } = await chrome.storage.local.get("settings");
  fill({ ...DEFAULTS, ...(settings ?? {}) });
}

$("save").addEventListener("click", async () => {
  const minutes = Math.max(1, Math.round(Number($("allow").value)) || DEFAULTS.allowMinutes);
  const settings = {
    sites: $("sites").value,
    days: dayBoxes.filter((cb) => cb.checked).map((cb) => Number(cb.value)),
    cutoff: $("cutoff").value || DEFAULTS.cutoff,
    allowMinutes: minutes,
    fallback: $("fallback").value,
    walkUrl: $("walk-url").value.trim(),
  };
  await chrome.storage.local.set({ settings });
  $("allow").value = minutes;
  $("status").textContent = "Saved";
  setTimeout(() => { $("status").textContent = ""; }, 2000);
});

// Live status: what the extension currently thinks (helps when a site isn't paused).
const hhmm = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
async function showState() {
  const { settings } = await chrome.storage.local.get("settings");
  const s = { ...DEFAULTS, ...(settings ?? {}) };
  const { status, allowances = {} } = await chrome.storage.session.get(["status", "allowances"]);
  const now = Date.now();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const parts = [`Now ${hhmm(now)} (${tz})`];
  if (status?.error) parts.push(`Error: ${status.error}`);
  else if (status) parts.push(status.active ? `Active until ${s.cutoff}, ${status.rules} site rule(s)` : "Not active now");
  const allowed = Object.entries(allowances).filter(([, exp]) => exp > now)
    .map(([d, exp]) => `${d} (${Math.ceil((exp - now) / 60000)} min)`);
  if (allowed.length) parts.push(`Go-anyway open: ${allowed.join(", ")}`);
  if (status?.at) parts.push(`checked ${hhmm(status.at)}`);
  $("state").textContent = parts.join(" · ");
}

load();
showState();
setInterval(showState, 5000);
