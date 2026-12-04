// Pure helpers for the pause page (no DOM, no chrome APIs).

const FMT = { weekday: "short", month: "short", day: "numeric" };

// "YYYY-MM-DD" -> local-midnight Date, or null.
export function parseLocalDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

const dayNumber = (d) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);

export function entryLabel(dateStr, today) {
  const d = parseLocalDate(dateStr);
  if (!d) return "You wrote:";
  const when = d.toLocaleDateString("en-US", FMT);
  const age = dayNumber(today) - dayNumber(d);
  const ago = agoText(age);
  return ago ? `${ago} (${when}) you wrote:` : `On ${when} you wrote:`;
}

// Relative wording for an entry `age` days old; null when only a date fits.
function agoText(age) {
  if (age === 0) return "Today";
  if (age === 1) return "Last night";
  if (age === 2) return "Two days ago";
  if (age >= 3 && age <= 6) return `${age} days ago`;
  if (age >= 7 && age <= 13) return "Last week";
  return null;
}

export function limitTodos(todos, max = 5) {
  const all = Array.isArray(todos) ? todos : [];
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max) };
}

// Items from the host: `items` ({text, checkbox}) when present, else plain `todos`.
function entryItems(entry) {
  if (Array.isArray(entry?.items)) {
    return entry.items.filter((i) => typeof i?.text === "string").map((i) => ({ text: i.text, checkbox: !!i.checkbox }));
  }
  return (Array.isArray(entry?.todos) ? entry.todos : []).map((t) => ({ text: String(t), checkbox: false }));
}

// `todos`: texts; `tasks[i]`: true when todos[i] was a "- [ ]" checkbox.
export function buildView(entry, fallback, today) {
  const text = typeof entry?.text === "string" ? entry.text.trim() : "";
  const { shown, more } = limitTodos(entryItems(entry));
  const todos = shown.map((i) => i.text);
  const tasks = shown.map((i) => i.checkbox);
  if (!text) {
    return { label: null, text: null, fallback: shown.length ? null : fallback, todos, tasks, more };
  }
  return { label: entryLabel(entry.date, today), text, fallback: null, todos, tasks, more };
}

// First sentence of the reflection (shown emphasized) and the rest.
export function splitLead(text) {
  const t = String(text ?? "").trim();
  const m = /^([\s\S]*?[.!?])(\s+)([\s\S]+)$/.exec(t);
  if (!m || m[1].includes("\n\n")) {
    const i = t.indexOf("\n\n");
    return i < 0 ? { lead: t, rest: "" } : { lead: t.slice(0, i), rest: t.slice(i + 2) };
  }
  return { lead: m[1], rest: m[3] };
}

// Pause-page button id for a keydown, or null. Plain keys only (no modifiers),
// so browser shortcuts like Ctrl+W keep working.
const SHORTCUTS = { b: "back", w: "walk", l: "later", e: "edit" };
export function shortcutFor(ev) {
  if (!ev || ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  return SHORTCUTS[String(ev.key ?? "").toLowerCase()] ?? null;
}

// Hostname of an http(s) URL, lowercased; null otherwise.
export function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}
