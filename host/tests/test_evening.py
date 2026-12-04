import tempfile
import unittest
from datetime import date
from pathlib import Path

from mindful_pause.evening import main, obsidian_uri, open_command, year_heading_line

SAMPLE = """# Daily Reflection
## 2025
### [[2025-12-31]]
x
## 2026
### [[2026-12-04]]
y
"""
NOTE = "/home/alex/Notes Vault/📓 Journal/Daily Reflection.md"


class EveningTest(unittest.TestCase):
    def test_year_heading_line_found(self):
        self.assertEqual(year_heading_line(SAMPLE, 2026), 5)

    def test_year_heading_line_fallback(self):
        self.assertEqual(year_heading_line(SAMPLE, 2030), 2)
        self.assertEqual(year_heading_line("no headings\n", 2026), 1)

    def test_obsidian_uri_encodes_emoji_and_spaces(self):
        uri = obsidian_uri(NOTE, "Notes Vault")
        self.assertTrue(uri.startswith("obsidian://open?vault=Notes%20Vault&file="))
        self.assertNotIn(" ", uri)
        self.assertIn("Daily%20Reflection.md", uri)
        self.assertIn("%2F", uri)
        self.assertNotIn("Notes%20Vault%2F", uri.split("file=")[1])

    def test_obsidian_uri_no_vault_ancestor(self):
        self.assertEqual(obsidian_uri("/tmp/a b.md", "Nope"), "obsidian://open?path=%2Ftmp%2Fa%20b.md")
        self.assertEqual(obsidian_uri("/tmp/a b.md", ""), "obsidian://open?path=%2Ftmp%2Fa%20b.md")

    def test_open_command_nvim(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "Daily Reflection.md"
            p.write_text(SAMPLE, encoding="utf-8")
            cmd = open_command({"note": str(p), "editor": "nvim", "vault": "V"}, date(2026, 12, 4))
        self.assertEqual(cmd, ["xdg-terminal-exec", "nvim", "+5", str(p)])

    def test_open_command_nvim_unreadable(self):
        cmd = open_command({"note": "/nonexistent/x.md", "editor": "nvim", "vault": "V"}, date(2026, 1, 1))
        self.assertEqual(cmd, ["xdg-terminal-exec", "nvim", "+1", "/nonexistent/x.md"])

    def test_open_command_obsidian(self):
        cmd = open_command({"note": NOTE, "editor": "obsidian", "vault": "Notes Vault"}, date(2026, 12, 4))
        self.assertEqual(cmd[0], "xdg-open")
        self.assertTrue(cmd[1].startswith("obsidian://open?vault=Notes%20Vault&file="))

    def _main(self, stdout):
        calls = []

        class R:
            pass

        def run(argv, **kw):
            calls.append(argv)
            r = R()
            r.stdout = stdout
            return r

        popen_calls = []
        cfg = {"note": "/nonexistent/x.md", "editor": "nvim", "vault": "V"}
        main(cfg=cfg, run=run, popen=lambda *a, **k: popen_calls.append((a, k)), today=date(2026, 12, 4))
        return calls, popen_calls

    def test_main_clicked(self):
        calls, popen = self._main("reflect\n")
        self.assertEqual(calls[0][0], "notify-send")
        self.assertIn("--wait", calls[0])
        self.assertEqual(len(popen), 1)
        self.assertEqual(popen[0][0][0][:6],
                         ["systemd-run", "--user", "--collect", "--quiet", "--", "xdg-terminal-exec"])
        self.assertEqual(popen[0][0][0][6], "nvim")
        self.assertTrue(popen[0][1]["start_new_session"])

    def test_main_dismissed(self):
        _, popen = self._main("")
        self.assertEqual(popen, [])


if __name__ == "__main__":
    unittest.main()
