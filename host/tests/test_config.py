import os
import tempfile
import unittest
from pathlib import Path

from mindful_pause.config import load_config

DEFAULT_NOTE = os.path.expanduser("~/notes/Daily Reflection.md")


class LoadConfigTest(unittest.TestCase):
    def write(self, text):
        d = tempfile.mkdtemp()
        p = Path(d) / "config"
        p.write_text(text, encoding="utf-8")
        return p

    def test_missing_file_gives_defaults(self):
        c = load_config(Path(tempfile.mkdtemp()) / "nope")
        self.assertEqual(c, {"note": DEFAULT_NOTE, "editor": "nvim", "vault": ""})

    def test_overrides_and_comments(self):
        p = self.write("# x\n\neditor = obsidian\nunknown = 1\n  vault=Other  \n")
        c = load_config(p)
        self.assertEqual(c["editor"], "obsidian")
        self.assertEqual(c["vault"], "Other")
        self.assertEqual(c["note"], DEFAULT_NOTE)
        self.assertNotIn("unknown", c)

    def test_inline_comment_dropped(self):
        c = load_config(self.write("editor = nvim #obsidian\nvault = My Notes   # the vault\n"))
        self.assertEqual(c["editor"], "nvim")
        self.assertEqual(c["vault"], "My Notes")

    def test_tilde_expanded_in_note(self):
        c = load_config(self.write("note = ~/x/y.md\n"))
        self.assertEqual(c["note"], os.path.expanduser("~/x/y.md"))
        self.assertFalse(c["note"].startswith("~"))

    def test_value_with_spaces_and_emoji_kept_verbatim(self):
        c = load_config(self.write("note = /a b/⚛️ Areas/📓 J/n = 1.md\n"))
        self.assertEqual(c["note"], "/a b/⚛️ Areas/📓 J/n = 1.md")


if __name__ == "__main__":
    unittest.main()
