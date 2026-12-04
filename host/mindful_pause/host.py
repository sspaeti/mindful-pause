"""Native messaging host for Mindful Pause (stdio, 4-byte native-endian length framing)."""
import json
import os
import struct
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mindful_pause.config import load_config  # noqa: E402
from mindful_pause.evening import SYSTEMD_RUN, open_command  # noqa: E402
from mindful_pause.reflection import parse_reflection  # noqa: E402

DEFAULT_LOG = "~/.local/state/mindful-pause/log.jsonl"
CHOICES = ("back", "walk", "later", "anyway")


def handle(msg, cfg, log_path, run=subprocess.run):
    kind = msg.get("type") if isinstance(msg, dict) else None
    if kind == "get_reflection":
        try:
            text = Path(cfg["note"]).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as e:
            return {"ok": False, "error": type(e).__name__}
        return {"ok": True, "entry": parse_reflection(text)}
    if kind == "log":
        if msg.get("choice") not in CHOICES or not isinstance(msg.get("site"), str):
            return {"ok": False, "error": "bad log entry"}
        rec = {"ts": datetime.now().astimezone().isoformat(timespec="seconds"),
               "site": msg["site"], "choice": msg["choice"]}
        try:
            log_path = Path(log_path)
            log_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            with open(log_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        except OSError as e:
            return {"ok": False, "error": type(e).__name__}
        return {"ok": True}
    if kind == "walk_reminder":
        task = msg.get("task")
        body = f"Back? First thing: {task}" if task else "Back?"
        try:
            # stdout is the native-messaging pipe: keep the child off it.
            run(["systemd-run", "--user", "--quiet", "--collect", "--on-active=5m",
                 "--timer-property=AccuracySec=1s", "notify-send", "Mindful Pause", body],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, check=False)
        except OSError as e:
            return {"ok": False, "error": type(e).__name__}
        return {"ok": True}
    if kind == "open_note":
        try:
            # Own transient unit, like the evening reminder; stdio kept off the pipe.
            run(SYSTEMD_RUN + open_command(cfg, date.today()),
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, check=False)
        except OSError as e:
            return {"ok": False, "error": type(e).__name__}
        return {"ok": True}
    return {"ok": False, "error": "unknown type"}


def _read_exact(stream, n):
    buf = b""
    while len(buf) < n:
        chunk = stream.read(n - len(buf))
        if not chunk:
            return None
        buf += chunk
    return buf


def main():
    cfg = load_config(os.environ.get("MINDFUL_PAUSE_CONFIG"))
    log_path = Path(os.environ.get("MINDFUL_PAUSE_LOG", DEFAULT_LOG)).expanduser()
    stdin, stdout = sys.stdin.buffer, sys.stdout.buffer
    while True:
        head = _read_exact(stdin, 4)
        if head is None:
            return 0
        body = _read_exact(stdin, struct.unpack("=I", head)[0])
        if body is None:
            return 0
        try:
            resp = handle(json.loads(body.decode("utf-8")), cfg, log_path)
        except Exception as e:  # never crash the pipe
            print(f"mindful-pause host error: {e!r}", file=sys.stderr)
            resp = {"ok": False, "error": "internal error"}
        data = json.dumps(resp, ensure_ascii=False).encode("utf-8")
        stdout.write(struct.pack("=I", len(data)) + data)
        stdout.flush()


if __name__ == "__main__":
    sys.exit(main())
