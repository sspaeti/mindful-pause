"""Evening reminder: notify, and on click open the Daily Reflection note. Never writes it."""
import os
import subprocess
import sys
from datetime import date
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mindful_pause.config import load_config  # noqa: E402

SYSTEMD_RUN = ["systemd-run", "--user", "--collect", "--quiet", "--"]


def year_heading_line(text, year):
    first = None
    for n, line in enumerate(text.splitlines(), 1):
        if line.rstrip() == f"## {year}":
            return n
        if first is None and line.startswith("## "):
            first = n
    return first or 1


def obsidian_uri(note, vault):
    p = Path(note)
    for parent in p.parents:
        if vault and parent.name == vault:
            rel = p.relative_to(parent).as_posix()
            return f"obsidian://open?vault={quote(vault, safe='')}&file={quote(rel, safe='')}"
    # No vault name given (or not in the path): Obsidian resolves the vault itself.
    return f"obsidian://open?path={quote(str(p), safe='')}"


def open_command(cfg, now):
    if cfg["editor"] == "obsidian":
        return ["xdg-open", obsidian_uri(cfg["note"], cfg["vault"])]
    try:
        text = Path(cfg["note"]).read_text(encoding="utf-8")
        line = year_heading_line(text, now.year)
    except (OSError, UnicodeDecodeError):
        line = 1
    return ["xdg-terminal-exec", "nvim", f"+{line}", cfg["note"]]


def main(cfg=None, run=subprocess.run, popen=subprocess.Popen, today=None):
    cfg = cfg or load_config(os.environ.get("MINDFUL_PAUSE_CONFIG"))
    res = run(["notify-send", "--app-name=Mindful Pause", "--action=reflect=Reflect",
               "--wait", "Mindful Pause", "How was today?"],
              capture_output=True, text=True)
    if (res.stdout or "").strip() == "reflect":
        # Own transient unit: survives the oneshot service's cgroup teardown.
        popen(SYSTEMD_RUN + open_command(cfg, today or date.today()), start_new_session=True)


if __name__ == "__main__":
    main()
