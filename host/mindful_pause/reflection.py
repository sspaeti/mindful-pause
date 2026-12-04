"""Parse the newest non-empty entry of the Daily Reflection note."""
import re

HEADING = re.compile(r"^###\s+(?:\[\[)?(\d{4}-\d{2}-\d{2})(?:\]\])?\s*$")
# "- text", "- [ ] text", "- [x] text"; also bare "-", "- " and "- [ ]" (empty content).
ITEM = re.compile(r"^[-*](?:\s+|$)(?:\[( |x|X)\](?:\s+|$))?(.*)$")


def _parse_body(lines):
    items, paras, cur = [], [], []
    for line in lines:
        if line.startswith("## "):
            break
        if not line.strip():
            if cur:
                paras.append(" ".join(cur))
                cur = []
            continue
        if line[0].isspace():
            if re.match(r"^\s+[-*]\s", line):
                continue
            cur.append(line.strip())
            continue
        m = ITEM.match(line)
        if m:
            content = m.group(2).strip()
            if content and m.group(1) not in ("x", "X"):
                items.append({"text": content, "checkbox": m.group(1) == " "})
            continue
        cur.append(line.strip())
    if cur:
        paras.append(" ".join(cur))
    return "\n\n".join(paras), items


def _skip_frontmatter(all_lines):
    """Drop a leading YAML frontmatter block (first non-empty line is ---)."""
    i = 0
    while i < len(all_lines) and not all_lines[i].strip():
        i += 1
    if i < len(all_lines) and all_lines[i].rstrip() == "---":
        for j in range(i + 1, len(all_lines)):
            if all_lines[j].rstrip() == "---":
                return all_lines[j + 1:]
    return all_lines


def parse_reflection(text):
    lines = []
    for line in _skip_frontmatter(text.splitlines()):
        if line.rstrip() == "---":
            break
        lines.append(line)
    entries, current = [], None
    for line in lines:
        m = HEADING.match(line)
        if m:
            current = (m.group(1), [])
            entries.append(current)
        elif current is not None:
            current[1].append(line)
    for date, body in entries:
        t, items = _parse_body(body)
        if t or items:
            # "todos": plain texts (walk reminder); "items": same, plus whether
            # each was a "- [ ]" checkbox so the pause page can show it as one.
            return {"date": date, "text": t, "todos": [i["text"] for i in items], "items": items}
    return None
