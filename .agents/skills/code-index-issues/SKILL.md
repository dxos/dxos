---
name: code-index-issues
description: >-
  Work the code-index issue tracker — the `C-N` issues filed from the code-index web UI's
  command menu (⇧⌘P "Submit issue…"), kept in a local SQLite database and mirrored as committed
  markdown in `tools/code-index/issues/`. Use when asked about "code-index issues", when an issue id
  like "C-12" comes up, when asked to "work the issue queue", fix or close code-index issues, sync
  them, or start, run or end an "overnight run" (a cloud session held by a Stop hook until every
  issue is closed or blocked).
---

# Code-index issues

The tracker has two stores that `issue sync` keeps equal:

| Store    | Where                                 | Who uses it                                        |
| -------- | ------------------------------------- | -------------------------------------------------- |
| SQLite   | `~/.code-index/issues.sqlite`         | the web UI files here; holds screenshots           |
| Markdown | `tools/code-index/issues/C-N.md`      | committed; the cloud run reads and writes only this |

The CLI picks a store by itself: the database when one exists, the markdown otherwise. Force one
with `CODE_INDEX_ISSUES_STORE=md` or `=sqlite`. Screenshots never leave the database; a file only
says `screenshot: image/jpeg` in its frontmatter.

## Commands

All run from the repo root as `bun tools/code-index/bin/code-index.ts issue <verb>`.

| Verb                              | Does                                                                 |
| --------------------------------- | -------------------------------------------------------------------- |
| `list [--all] [--json]`           | open and blocked issues; `--all` adds closed                         |
| `show C-N [--json]`               | text, comments, UI state and metadata; writes the screenshot to a file |
| `new '<text>'`                    | files an issue from the terminal                                     |
| `comment C-N '<text>'`            | adds to the discussion                                               |
| `close C-N --note '<fix, commit>'` | closes; the note is the resolution                                  |
| `block C-N --note '<question>'`   | waits on a decision from the user                                     |
| `reopen C-N`                      | back to open                                                          |
| `sync`                            | merges database and markdown both ways (local only)                  |

## Working one issue

1. `issue show C-N`. Open the screenshot if there is one; the `State` block says which tab, cards
   and comparison the UI showed.
2. Reproduce it: a test, or the running UI.
3. Fix it. Verify the fix the way you reproduced it. Run `npx tsc --noEmit -p tsconfig.json` and the
   tests in `tools/code-index`.
4. `issue close C-N --note '<what changed>'`, then commit the fix **with** the issue file, one issue
   per commit: `code-index: <summary> (C-N)`.
5. If it needs a decision only the user can make (C-4, linking another repo, is the example), do not
   guess: `issue block C-N --note '<the question, and the options you see>'`.

**Never close an issue without a verified fix.** A blocked issue with a clear question is a good
outcome; a closed issue that is not fixed is the worst one.

## Local and cloud

The cloud session has no database, so the markdown is the hand-off.

1. **Locally, before:** `issue sync`, then commit and push `tools/code-index/issues/`.
2. **In the cloud:** start the run, work every open issue as above, commit each fix with its issue
   file, push as you go.
3. **Locally, after:** pull, then `issue sync`. The database takes the closes, blocks and comments;
   commit any files the sync changed.

Sync rules: the later `updated` wins status, text and resolution; comments from both sides are kept.
If both sides filed a different issue under the same number, the markdown one is renumbered and the
sync prints a warning.

## The overnight run

A Stop hook (`.claude/hooks/code-index-issues-stop.sh`) holds the session while any markdown issue is
`open`. It is on only while the marker `.claude/.code-index-issues-run` exists.

```bash
bash .claude/scripts/code-index-issues-run.sh start    # the hook starts holding
bash .claude/scripts/code-index-issues-run.sh status   # marker, and which issues are open
bash .claude/scripts/code-index-issues-run.sh stop     # end the run
```

The hook lets the session stop when every issue is closed or blocked. If five stops in a row change
nothing (no issue closed, blocked or touched), it lets the stop through and reports the run stalled.
Stop the run when you are done; the marker is not committed.
