export const DEFAULTS = {
  sites: "x.com\nlinkedin.com\nbsky.app\nreddit.com\n=substack.com",
  days: [1, 2, 3, 4, 5],
  cutoff: "15:00",
  allowMinutes: 15,
  fallback: "First the work. The feed will still be there at 3 PM.",
  walkUrl: "",
};

export function parseSites(text) {
  const out = [];
  const seen = new Set();
  for (let line of String(text ?? "").split("\n")) {
    line = line.trim().toLowerCase();
    if (!line || line.startsWith("#")) continue;
    let exact = false;
    if (line.startsWith("=")) { exact = true; line = line.slice(1).trim(); }
    line = line.replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
    if (!line || seen.has(line)) continue;
    seen.add(line);
    out.push({ domain: line, exact });
  }
  return out;
}
