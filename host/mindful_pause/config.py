"""Config loader for ~/.config/mindful-pause/config (key = value lines)."""
import os
import re
from pathlib import Path

DEFAULTS = {
    "note": "~/notes/Daily Reflection.md",
    "editor": "nvim",
    "vault": "",
}

DEFAULT_PATH = "~/.config/mindful-pause/config"


def load_config(path=None):
    p = Path(path if path is not None else DEFAULT_PATH).expanduser()
    cfg = dict(DEFAULTS)
    try:
        text = p.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        text = ""
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        # "editor = nvim  # or obsidian": drop inline comments (space + #).
        line = re.split(r"\s+#", line, maxsplit=1)[0]
        key, value = line.split("=", 1)
        key = key.strip()
        if key in DEFAULTS:
            cfg[key] = value.strip()
    cfg["note"] = os.path.expanduser(cfg["note"])
    return cfg
