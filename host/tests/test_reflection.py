import unittest

from mindful_pause.reflection import parse_reflection

SAMPLE = """# Daily Reflection

Daily Questions:
> How was today?
> *(optional)* What's open for tomorrow?

## 2026
### [[2026-12-04]]
Scattered morning, checked the feed three times before 10. Afternoon good, finished the draft.
- Book: outline chapter 7
- [ ] send invoice
- [x] reply to Alex

### [[2026-12-03]]
older text

---
Origin: [[Todos]], ...
"""


class ParseReflectionTest(unittest.TestCase):
    def test_newest_entry_with_text_and_todos(self):
        r = parse_reflection(SAMPLE)
        self.assertEqual(r["date"], "2026-12-04")
        self.assertEqual(r["text"], "Scattered morning, checked the feed three times before 10. Afternoon good, finished the draft.")
        self.assertEqual(r["todos"], ["Book: outline chapter 7", "send invoice"])

    def test_empty_newest_heading_is_skipped(self):
        r = parse_reflection("## 2026\n### [[2026-12-05]]\n\n" + SAMPLE.split("## 2026\n", 1)[1])
        self.assertEqual(r["date"], "2026-12-04")

    def test_heading_without_wikilink(self):
        r = parse_reflection("## 2026\n### 2026-12-04\nhello\n")
        self.assertEqual(r, {"date": "2026-12-04", "text": "hello", "todos": [], "items": []})

    def test_todos_only_entry(self):
        r = parse_reflection("### [[2026-12-04]]\n- a\n- b\n")
        self.assertEqual(r["text"], "")
        self.assertEqual(r["todos"], ["a", "b"])

    def test_star_bullets_and_uppercase_X(self):
        r = parse_reflection("### [[2026-12-04]]\n* a\n- [X] b\n- [ ] c\n")
        self.assertEqual(r["todos"], ["a", "c"])

    def test_items_mark_checkboxes(self):
        r = parse_reflection("### [[2026-12-04]]\n- plain\n- [ ] task\n- [x] done\n")
        self.assertEqual(r["items"], [{"text": "plain", "checkbox": False}, {"text": "task", "checkbox": True}])

    def test_indented_subitems_ignored(self):
        r = parse_reflection("### [[2026-12-04]]\nhi\n- a\n  - sub\n\t* sub2\n")
        self.assertEqual(r["todos"], ["a"])
        self.assertEqual(r["text"], "hi")

    def test_stops_at_footer(self):
        r = parse_reflection("### [[2026-12-04]]\nhi\n\n---\nOrigin: [[Todos]]\n")
        self.assertEqual(r["text"], "hi")
        self.assertNotIn("Origin", r["text"])

    def test_multiline_text_joined_with_blank_line(self):
        r = parse_reflection("### [[2026-12-04]]\np1\n\np2\n")
        self.assertEqual(r["text"], "p1\n\np2")

    def test_no_entries_returns_none(self):
        self.assertIsNone(parse_reflection("# Daily Reflection\n\nDaily Questions:\n> How was today?\n\n## 2026\n"))

    def test_questions_blockquote_not_parsed(self):
        r = parse_reflection(SAMPLE)
        self.assertNotIn("How was today", r["text"])
        self.assertNotIn("How was today", " ".join(r["todos"]))

    def test_year_heading_ends_entry(self):
        r = parse_reflection("### [[2026-01-01]]\nhi\n## 2025\nnope\n")
        self.assertEqual(r["text"], "hi")

    def test_yaml_frontmatter_is_skipped(self):
        r = parse_reflection("---\ntags: [journal]\naliases: []\n---\n" + SAMPLE)
        self.assertEqual(r["date"], "2026-12-04")
        self.assertEqual(r["todos"], ["Book: outline chapter 7", "send invoice"])
        self.assertNotIn("Origin", r["text"])

    def test_frontmatter_after_blank_lines(self):
        r = parse_reflection("\n---\ntags: x\n---\n### [[2026-12-04]]\nhi\n---\nfooter\n")
        self.assertEqual(r["text"], "hi")

    def test_empty_and_checkbox_only_items_skipped(self):
        r = parse_reflection("### [[2026-12-04]]\nhi\n-\n- \n- [ ]\n- [x]\n* \n- [ ]   \n- real\n")
        self.assertEqual(r["todos"], ["real"])
        self.assertEqual(r["text"], "hi")

    def test_bare_dash_is_not_text(self):
        r = parse_reflection("### [[2026-12-04]]\n-\n")
        self.assertIsNone(r)
        r = parse_reflection("### [[2026-12-04]]\n- \nok\n")
        self.assertEqual(r["text"], "ok")
        self.assertNotIn("-", r["text"])

    def test_dash_without_space_is_text(self):
        r = parse_reflection("### [[2026-12-04]]\n-5 degrees today\n")
        self.assertEqual(r["text"], "-5 degrees today")
        self.assertEqual(r["todos"], [])

    def test_empty_string(self):
        self.assertIsNone(parse_reflection(""))


if __name__ == "__main__":
    unittest.main()
