import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from mindful_pause.host import handle

SAMPLE = """## 2026
### [[2026-12-04]]
Good day.
- Book: outline
"""
HOST = Path(__file__).resolve().parent.parent / "mindful_pause" / "host.py"


class HostTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.note = self.tmp / "note.md"
        self.note.write_text(SAMPLE, encoding="utf-8")
        self.cfg = {"note": str(self.note), "editor": "nvim", "vault": "V"}
        self.log = self.tmp / "state" / "sub" / "log.jsonl"

    def test_get_reflection_reads_note(self):
        r = handle({"type": "get_reflection"}, self.cfg, self.log)
        self.assertTrue(r["ok"])
        self.assertEqual(r["entry"]["date"], "2026-12-04")

    def test_get_reflection_missing_note(self):
        cfg = dict(self.cfg, note=str(self.tmp / "nope.md"))
        r = handle({"type": "get_reflection"}, cfg, self.log)
        self.assertFalse(r["ok"])
        self.assertIn("error", r)

    def test_log_appends_json_line(self):
        for _ in range(2):
            r = handle({"type": "log", "site": "x.com", "choice": "anyway"}, self.cfg, self.log)
            self.assertEqual(r, {"ok": True})
        lines = self.log.read_text().splitlines()
        self.assertEqual(len(lines), 2)
        for l in lines:
            d = json.loads(l)
            self.assertEqual((d["site"], d["choice"]), ("x.com", "anyway"))
            self.assertIn("ts", d)
        self.assertEqual(oct(self.log.parent.stat().st_mode & 0o777), "0o700")

    def test_walk_reminder_argv_with_task(self):
        calls = []
        r = handle({"type": "walk_reminder", "task": "Book: outline"}, self.cfg, self.log,
                   run=lambda argv, **kw: calls.append((argv, kw)))
        self.assertTrue(r["ok"])
        argv, kw = calls[0]
        self.assertEqual(argv, ["systemd-run", "--user", "--quiet", "--collect", "--on-active=5m",
                                "--timer-property=AccuracySec=1s", "notify-send", "Mindful Pause",
                                "Back? First thing: Book: outline"])
        self.assertEqual(kw, {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "check": False})

    def test_walk_reminder_argv_without_task(self):
        calls = []
        handle({"type": "walk_reminder", "task": None}, self.cfg, self.log,
               run=lambda argv, **kw: calls.append(argv))
        self.assertEqual(calls[0][-1], "Back?")

    def test_open_note_launches_editor_in_own_unit(self):
        calls = []
        r = handle({"type": "open_note"}, self.cfg, self.log,
                   run=lambda argv, **kw: calls.append((argv, kw)))
        self.assertTrue(r["ok"])
        argv, kw = calls[0]
        self.assertEqual(argv[:6], ["systemd-run", "--user", "--collect", "--quiet", "--", "xdg-terminal-exec"])
        self.assertEqual(argv[6], "nvim")
        self.assertEqual(argv[-1], str(self.note))
        self.assertEqual(kw, {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "check": False})

    def test_open_note_obsidian(self):
        calls = []
        cfg = dict(self.cfg, editor="obsidian")
        handle({"type": "open_note"}, cfg, self.log, run=lambda argv, **kw: calls.append(argv))
        self.assertEqual(calls[0][5], "xdg-open")
        self.assertTrue(calls[0][6].startswith("obsidian://open?path="))  # note not inside a vault named V

    def test_unknown_type(self):
        self.assertEqual(handle({"type": "zzz"}, self.cfg, self.log),
                         {"ok": False, "error": "unknown type"})

    def test_framing_roundtrip(self):
        conf = self.tmp / "config"
        conf.write_text(f"note = {self.note}\n", encoding="utf-8")
        env = dict(os.environ, MINDFUL_PAUSE_CONFIG=str(conf), MINDFUL_PAUSE_LOG=str(self.log))
        body = json.dumps({"type": "get_reflection"}).encode()
        out = subprocess.run([sys.executable, "-I", str(HOST)], input=struct.pack("=I", len(body)) + body,
                             capture_output=True, env=env, timeout=20)
        n = struct.unpack("=I", out.stdout[:4])[0]
        resp = json.loads(out.stdout[4:4 + n])
        self.assertEqual(len(out.stdout), 4 + n)
        self.assertTrue(resp["ok"])
        self.assertEqual(resp["entry"]["date"], "2026-12-04")


if __name__ == "__main__":
    unittest.main()
