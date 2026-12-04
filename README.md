# Mindful Pause

A small Chromium extension (built for Brave, works in Chrome and Chromium) that puts a short pause in front of distracting sites during your working hours. Instead of the feed, you see your own reflection from last night and your to-dos for today. "Go anyway" is always one click away. Nothing is blocked; the choice just becomes a conscious one.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pause-dark.png">
    <img alt="Mindful Pause: before x.com loads, the pause page shows last night's reflection (first sentence highlighted), today's to-dos, and the buttons Back to work, Walk / change place, Later, Edit note and go anyway (example data)" src="docs/pause-light.png" width="640">
  </picture>
  <br><sub>The pause page in front of x.com (example data).</sub>
</p>

## Why

I built this for myself. I caught myself opening X, LinkedIn, Bluesky or my blog stats by reflex: first thing in the morning with coffee ("how are my posts doing?"), and again every time a task got hard. One quick check pulled in replies and messages, the important work slipped, and the evening ended with the feeling that the day was lost.

Blockers never stuck. Every one of them had an off switch, and I used it ("just for an hour"). Since I'm the admin of my own machine and need these sites for work (sharing articles, client posts), a harder wall wasn't the answer either. What did help long-term was removing the hook itself, for example YouTube with watch history off, so the home page is empty.

So this is a **mirror, not a wall**:

- **Interrupt the reflex before the reward arrives.** The pause page replaces the site before anything loads, so there is no notification badge to glance at.
- **Show your own words.** A generic "stay focused" message is easy to ignore. Your own sentence from last night ("lost the morning to X again") is not.
- **Offer a better next move.** Back to work with the first to-do in front of you, or a walk when you're stuck. Later in the day, the sites are all yours again.
- **No stats, no streaks, no shame.** Nothing to game.

The evening half closes the loop: a reminder asks "How was today?" and opens your reflection note. The next morning, that line is what you see before the feed.

More background: [Well-Being in Times of Algorithms](https://www.ssp.sh/blog/well-being-algorithms/).

## How it works

```
 you type x.com / click a link
            │
            ▼
 ┌───────────────────────────┐   before cutoff, on an active day?
 │ extension (service worker)│── no ──▶ site loads normally
 └───────────────────────────┘
            │ yes
            ▼
 ┌───────────────────────────┐   native messaging    ┌──────────────────────────┐
 │ pause page                │ ◀───────────────────▶ │ helper (Python, stdlib)  │
 │ your reflection + to-dos  │   get_reflection,     │ reads your note (only),  │
 │ back · walk · later · edit│   log, open_note,     │ logs your choice,        │
 │ go anyway →               │   walk_reminder       │ opens nvim / Obsidian    │
 └───────────────────────────┘                       └──────────────────────────┘

 17:30 weekdays: systemd timer ─▶ "How was today?" notification ─▶ opens the note
```

- **Catching the page load.** Session redirect rules (`declarativeNetRequest`) catch normal page loads before the site renders. Some sites (x.com, Reddit) answer from a cached service worker, which those rules never see. A navigation check catches those, and redirects that land on a listed site (like a `301` short link). While the pause is active, the extension also removes the listed sites' service workers every 10 minutes, so loads go through the network again. Cookies, logins and drafts are not touched.
- **Open tabs are never touched.** A tab that already shows a listed site is left alone, including reloads, browser restarts and tabs coming back from memory saving. Only new loads are paused, so you never lose a half-written post.
- **Go anyway** allows that site for 15 minutes (configurable), then the pause comes back for new tabs.
- **The note is read fresh** every time the pause page opens and when you switch back to it. Nothing in this project ever writes to your note.

## Install

Requirements: Linux with systemd, Python 3, a Chromium-based browser. The evening reminder uses `notify-send` and `xdg-terminal-exec` (for nvim) or `xdg-open` (for Obsidian).

```sh
make install
```

This copies the helper to `~/.local/lib/mindful-pause/`, registers it for Brave Origin, Brave, Chrome and Chromium (whichever exist), writes a default config **only if none exists**, and enables the evening timer (Mon–Fri 17:30).

Then, once, by hand:

1. Open `brave://extensions` (or `chrome://extensions`).
2. Turn on Developer mode.
3. Click "Load unpacked" and select the `extension/` folder.
4. Check that the ID shown matches `make id`. It is fixed by the `key` in `manifest.json`, and the helper only talks to that ID.

After pulling updates: run `make install` again and click reload on the extension. Your settings are kept.

## Where your settings live

| What | Where | Survives updates? |
|---|---|---|
| Note path, editor, vault | `~/.config/mindful-pause/config` | Yes. `make install` never overwrites it. Keep it in your dotfiles if you like (a symlink works). |
| Sites, days, cutoff, go-anyway minutes, fallback line, walk link | Browser extension storage (options page) | Yes, across reloads and updates. Removing the extension deletes them. |
| Your choices (back / walk / later / anyway) | `~/.local/state/mindful-pause/log.jsonl` | Yes. Only for you; the extension shows no stats. |

### Config file

`~/.config/mindful-pause/config`, `key = value` lines. `#` starts a comment.

| Key      | Default                        | Meaning |
|----------|--------------------------------|---------|
| `note`   | `~/notes/Daily Reflection.md`  | Your reflection note (read only) |
| `editor` | `nvim`                         | `nvim` or `obsidian`, for "Edit note" and the evening reminder |
| `vault`  | empty                          | Obsidian vault name. Empty: Obsidian opens the note by its path |

## Note format

The pause page shows the newest dated entry that has content:

```markdown
## 2026
### [[2026-12-04]]
Lost the morning to the feed again. Afternoon was good, finished the draft.
- outline chapter 7
- [ ] send invoice
- [x] done items are hidden
  - sub-items are ignored
```

- Plain lines are your reflection. The **first sentence** is shown highlighted. Use it for the honest part.
- Top-level `- ` lines are today's to-dos; `- [ ]` shows as a checkbox, `- [x]` is hidden.
- Newest entry on top. Headings `### [[YYYY-MM-DD]]` or `### YYYY-MM-DD`. Frontmatter and a `---` footer are fine.
- The label says how old the entry is: Today, Last night, Two days ago, … Last week, or the date.
- An empty or missing note shows the fallback line instead.

## Options page

`brave://extensions` → Mindful Pause → Details → Extension options. The top line shows the live state: current time, whether the pause is active, and which sites are open after "go anyway".

- **Sites**, one per line. A `=` prefix matches only that host and `www`, so `=substack.com` pauses the Substack app but not `someone.substack.com` articles. Without it, subdomains match too. Short links that redirect to a listed site are caught automatically.
- **Active days** (default Mon–Fri) and **active until** (default 15:00): the pause runs from midnight until then.
- **Go-anyway minutes** (default 15).
- **Fallback line**, shown when there is no reflection.
- **Walk link**, opened by "Walk / change place" (empty: just close the tab).

## Pause page

| Button | Key | What it does |
|---|---|---|
| Back to work | `b` | Closes the tab |
| Walk / change place | `w` | Opens your walk link; a "Back?" notification with your first to-do follows 5 minutes later |
| Later, after 15:00 | `l` | Closes the tab |
| Edit note | `e` | Opens the note in nvim or Obsidian; the page refreshes when you come back |
| go anyway → | none, on purpose | Opens the site and allows it for 15 minutes |

## Uninstall

```sh
make uninstall
```

Removes the helper, host manifests and timer. Keeps your config and the log. Remove the extension in `brave://extensions`.

## Tests

```sh
make test
```

Python helper tests (`unittest`) and Node extension tests (`node --test`). No dependencies to install.

## First-run checklist

- [ ] Typing `x.com` shows the pause page, with no flash of the site.
- [ ] A short link that redirects to a listed site (e.g. a `301` to x.com) lands on the pause page.
- [ ] "Go anyway" returns to the exact URL, including `?`, `&` and `#` (try `https://x.com/search?q=a&f=live#top`).
- [ ] `someone.substack.com/p/...` loads normally.
- [ ] "Back to work" closes the tab; as the only tab in the window, the window stays open.
- [ ] A tab that already showed the site before is untouched: reload it, restart the browser.
- [ ] `e` opens your note; after saving and switching back, the page shows the change.
- [ ] Evening: `systemctl --user start mindful-pause-evening.service`, click Reflect, your editor opens on the note.

## License

[MIT](LICENSE)
