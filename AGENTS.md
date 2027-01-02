# Agent Guidelines for DXOS

This file is the shared, harness-agnostic entrypoint for coding agents.

- `CLAUDE.md` and `GEMINI.md` are symlinks to it.
- Keep it thin and durable — deep how-to lives in `.agents/skills/*`;
- environment setup and running an app (Storybook, Composer) live in `REPOSITORY_GUIDE.md`
  §Quickstart.

## Start of session

- On the Claude harness, a global `SessionStart` hook injects a `SESSION CONTEXT`
  block (cwd, toplevel, branch, verdict) — trust it and follow its directive. If
  no such block is present (other harnesses), run this before any file op:
  ```
  git rev-parse --show-toplevel && git branch --show-current
  ```
- **The branch, not the directory, decides whether editing is safe:**
  - Non-`main` branch (normally `claude/…`) → proceed — even if the toplevel is
    the primary checkout instead of the assigned worktree (a known harness
    mis-instantiation; say so once — it affects only Desktop UI pairing, never
    data safety). Never run `git worktree add` to "fix" it.
  - `main` → write nothing here. Research (reads, greps, subagents) is fine and
    is the normal reason a session starts on `main`. The moment the work turns
    to editing, **call the harness's `EnterWorktree` tool yourself and carry on**
    — do NOT stop to ask, and do NOT offer "start a new session" or "you make a
    worktree" as options. That tool is the sanctioned promotion path and is not
    the `git worktree add` / `git checkout -b` banned under Non-negotiables:
    those are raw git commands that desync the harness's own record. Ask only if
    `EnterWorktree` itself fails.
- **Cloud sandbox sessions differ.** If `CLAUDE_CODE_REMOTE` is set you are in the Claude Code
  cloud sandbox. `.claude/settings.json` hooks fire there as they do locally, so `/mode` and the
  branch/worktree guards behave normally. What is missing is everything outside the clone:
  `~/.claude` starts empty, so `/dxos:project` answers `Unknown command` until
  `.claude/scripts/bootstrap-plugins.sh` installs the plugin, and `gh` is absent (use the
  `mcp__github__*` tools). `moon`, `oxfmt`, and `node_modules` exist only where the environment
  ran `.config/claude-code-setup.sh` — establish which case you are in before running a build.
  The container is ephemeral, so push before you stop. Full details, including how to reach HTTPS
  from Chromium → `cloud-sandbox` skill.
- First reply: confirm these instructions and follow the reporting rule below.
- If unsure how to implement something, ask rather than guess.
- **The only setup question worth asking is whether to register a project.** Not
  every session earns a `TASKS.md`/`DESIGN.md` and a registry entry. When work
  begins, ask that one question (numbered, alongside the plan) and decide
  everything else — worktree, branch, commits — yourself.

## Responding to the user

These govern the **shape of every reply**, not the work. They are canonical
here, and on the Claude harness `.claude/hooks/mode.sh` re-injects them on every
prompt — a rule stated only in an always-loaded file is diluted to nothing once
a large skill loads mid-session (see `.claude/README.md` §A).

- **Open the session with the worktree and the files you read.** One line naming
  the worktree directory you are in and the instruction/skill files in play.
  **First reply only** — repeating it every turn is noise, and the `SessionStart`
  hook already delivers the branch and toplevel deterministically.
- **Number every question and every set of options.** Never an unnumbered
  a-or-b, never a bare open question.
- **Options are commands to the agent.** Each option, and any closing question, names a task the
  agent will do and reads complete without the reply around it ("Commit and open the PR"). Never
  ask about the user's own action ("Have you run it?"): the app draws the answer as a button, and
  "I've run it" reads as the agent speaking. A step only the user can do is stated as a blocker,
  with no question after it.
- **Lead with the answer.** No preamble, no restatement of the request, no
  narration of what you are about to do.
- **Verbosity is a mode.** `terse` answers in 1–2 sentences, with follow-ups as a
  short flat numbered list; `normal` (the default) sets no budget but keeps
  length proportionate — length is earned by content, never by restating. Set it
  with `/mode terse` / `/mode normal`.
- **`/mode focus [task]` pins the work as well as the length.** It is `terse`
  plus one pinned task — with no task on the line, the previous instruction is
  the pin. While pinned, work on nothing else: no adjacent fixes, no CI or PR
  polling, and an off-task request gets one line naming the conflict plus a
  numbered choice. `/mode terse` or `/mode normal` clears the pin.
- These govern form only. They never override correctness, required safety
  steps, showing test/command output, or reporting a failure honestly.

## Working with the user

Treat the user as an expensive, intermittent resource — minimize round-trips.

- **Front-load dependencies.** At task start, identify everything you'll need
  from the user (credentials, assets, design decisions, manual verification) and
  gather/scaffold everything obtainable on your own first.
- **Ask in one batch.** Request all human inputs together, alongside a concise
  plan, and get a single go-ahead. Then run the rest uninterrupted.
- **Don't stall on one blocker.** If an unforeseen dependency appears mid-task,
  park it, continue all other reachable work, and surface it at the next
  checkpoint — interrupt immediately only when fully blocked.
- **Automate the user's role where you can.** If their step is mechanical
  (running a command, checking output), do it yourself rather than asking.
- **Name.** When the user's name is known, refer to them by it in commentary;
  otherwise use a neutral form of address.

## Non-negotiables

- **Never create, rename, or switch worktrees or branches.** The harness assigns
  this session's worktree and branch at startup and owns the pairing between
  them; the branch is named after the originating prompt, not the worktree
  directory, so the two names routinely differ and that is NOT a fault to
  "correct". Creating or renaming either breaks the harness's own record and
  makes your work invisible in the UI. Therefore:
  - Do NOT run `git worktree add`, `git checkout -b`/`-B`, `git switch -c`/`-C`,
    or `git branch -m`/`-M` (the `guard-branch.sh` hook denies these).
  - Do NOT create a new branch or a side worktree, even if a skill or tool
    suggests it. This overrides `superpowers:using-git-worktrees` — when the
    harness already assigned a workspace, it exists and you use it.
  - **The one exception is `EnterWorktree` on a session sitting on `main`.**
    There the harness assigned nothing, so the tool is how you get a workspace,
    not how you escape one. Call it without asking (see Start of session).
  - The `app-runner` skill's script also makes a worktree: detached, only to serve
    an app, never to work in. Use it when the user wants a pinned running copy.
  - Work only in the assigned directory; if you need a different branch, ask the
    user rather than switching.
- **Test after every step.** Never claim work is done without running the
  relevant build/test/lint and showing the result.
- **No casts to silence the type-checker.** `as any`, `as unknown as T`,
  widened `any` signatures, and non-null `!` are not fixes — fix the type at its
  source. `as const` is fine. See the `code-style` skill for the full rule and
  the pre-commit audit command.
- **Never suppress unhandled errors to go green.** Do not set
  `dangerouslyIgnoreUnhandledErrors` in any vitest config, and do not swallow
  unhandled rejections — surface them and fix the root cause (a suppressed
  teardown race hides real failures). Tolerate a specific known signature only
  via a narrowly-scoped `onUnhandledError`, never a blanket ignore. Full rule →
  `code-style` skill.
- **Fix flaky and slow tests as you go.** When a run or a CI log shows one, find the cause and fix it on your
  branch, even if your change did not cause it; a rerun is not a fix. Never fix one by raising a timeout, adding a
  retry or skipping it. Batch these fixes into one push. Quarantine → `trunk-quarantine` skill.
- **Never change or remove a copyright notice.** A contributor's copyright line
  stays exactly as written. The only permitted edit — when the lint header rule
  demands it — is ADDING a `Copyright <year> DXOS.org` line alongside the
  author's, never replacing it. Anything beyond that requires explicit
  direction from the user.
- **New packages are private.** Every new package MUST set `"private": true` in
  `package.json`; it is removed manually only after a trusted publisher exists.
- **New packages name a slice.** Set `"slice"` in `package.json` to the lowest slice in `.config/slices.yml` that
  allows the package's dependencies; `pnpm check-slices` fails without it.
- **Workspace deps use `workspace:*`.** Any in-repo `@dxos` package is added with
  `workspace:*`, never from the catalog. The catalog is for external packages
  only. Add deps with `pnpm add --filter "<project>" --save-catalog "<package>"`.
  **`peerDependencies` use `workspace:^`** (caret, not `*`) — a `*` pin reads as
  out-of-range on any bump and would cascade the fixed publish group to a
  spurious major. Do not "simplify" it to `*`. Why it matters:
  `.github/RELEASE-SPEC.md`.
- **Never edit while on the `main` branch.** The safety signal is the branch, not
  the directory: run `git branch --show-current` before your first edit. If it is
  `main`, stop — edits pollute the shared branch. Editing the primary checkout
  directory is fine when HEAD is your assigned `claude/…` branch (the ~10%
  mis-instantiation case in Start-of-session); the bare-root path does **not**
  imply `main`. `guard-worktree.sh` fences edits whose target working tree is on
  `main`, but treat it as a backstop, not a guarantee — self-verify the branch.
- **Commit nothing silently.** Before any commit/push, `git status` and account
  for every modified/untracked file — including the user's own edits in the
  shared worktree. Commit them or explicitly confirm exclusion.
- **Format before every commit and PR.** Run `pnpm format` (oxfmt) and stage the
  result before committing — do NOT rely on formatting files one at a time as you
  edit. CI's `check` job runs `oxfmt --check` and a **single** unformatted file
  fails the entire workflow (build/test/storybook included via the shared graph),
  wasting a full CI cycle. Never push a branch you have not formatted.

## Build, test, lint

Tasks run through `moon` (`moon run <package>:<task>`). See a package's
`moon.yml` for its available tasks.

- Build all: `moon exec --on-failure continue --quiet :build`
- Build one: `moon run <package>:build`
- Test one file: `moon run <package>:test -- path/to/file.test.ts`
- Test all: `MOON_CONCURRENCY=4 moon run :test -- --no-file-parallelism`
- Lint & fix: `moon run :lint -- --fix`
- Format: `pnpm format` (oxfmt — CI checks `oxfmt --check`, not prettier)
- Unused deps & dead files: `pnpm knip` (root deps are excluded — see `REPOSITORY_GUIDE.md`)
- Storybook: `moon run storybook-react:serve -- --port=<free port>` (9009 is only the default).
  **Each session runs its own — see "Long-running servers" below.** It periodically wedges;
  `serve` arms a watcher that captures the cause. If it wedges under a server you
  started another way, run `bash tools/storybook-react/diagnose.sh` BEFORE restarting —
  a restart destroys the evidence. → `REPOSITORY_GUIDE.md` §Storybooks.

A remote-cache warning from moon is harmless — builds work, they just don't share the team's
cache. Worth fixing anyway: `tools/moon-cache/install-certs.sh --op` installs the certificates
once per machine, for every worktree.

## Long-running servers

Applies to every long-running server — storybook, the Composer app, any `*:serve` task. The
specifics below are storybook's; the rules are the same for the others.

**Each session runs its own server, from its own worktree, on whatever port is free, and owns
it.** Do not ask the user which server, port or worktree to use, and do not ask them to start,
restart or wait for one — waiting on that question costs more than the server does. Start yours
in the background as soon as the work turns to UI (it takes minutes to come up) and keep working
while it does.

- **Pick a free port; never take one in use.** 9009 is only the default. Probe upward from it —
  `lsof -ti :<port> -sTCP:LISTEN` prints nothing for a free port — and start with
  `moon run storybook-react:serve-nodeps -- --port=<port>`. The `--port=` reaches the hang
  watcher too, so it watches your server and not someone else's.
- **Never stop a server you did not start.** One on another port is another session's, or the
  user's. Kill only the PID you own, from `lsof -ti :<your port> -sTCP:LISTEN`; never
  `pkill -f storybook`.
- **Each server serves ONE worktree, and that is invisible from the outside.** A server that
  answers may be serving a different worktree entirely — the page renders, and none of your
  changes are in it. Before using one to verify, confirm whose tree it serves: fetch a file that
  exists only in yours (`/@fs/<abs path to a file you just wrote>` returns 200), or check the
  process's cwd with `lsof -a -p <pid> -d cwd -Fn`.
- **Finish with a check and a link.** When you finish work on a story, confirm your server
  answers — `curl -s -o /dev/null -w '%{http_code}' --connect-timeout 2 --max-time 5 http://localhost:<port>/`
  is bounded, so a wedged server cannot hang the probe — and that its `index.json` lists the
  story. Then give the story's link on your port in the reply. A link to a server that is down,
  or to another worktree's, is not a link to your work.
- **If yours dies, restart it** on any free port, without asking.
- **`serve-nodeps` when the worktree is already built.** `serve` first runs every `:build` it
  depends on, and if another moon run (e.g. `composer-app:bundle`) is building the same
  packages, both rewrite the same `dist/types` and the builds fail with TS7016. Use `serve` only
  on a fresh worktree.
- **A stale module is not a hung server.** If `/@fs/<file>` still serves old code but
  `index.json` answers fast, the file watch was lost, not the server; the `dxos:rearm-watch`
  plugin in `tools/storybook-react/.storybook/main.ts` exists for exactly this, so suspect a regression there.
- **Unresponsive is usually not dead.** Wait ~3 minutes before concluding anything. If it
  is still down, run `tools/storybook-react/diagnose.sh` to capture the cause BEFORE
  restarting; a restart destroys the only evidence.
- **Do not run `moon run <pkg>:build` while your server is up** unless you need it — a build
  rewrites dist under the live watcher and reliably stalls the server. A package
  typecheck (`npx tsc --noEmit -p tsconfig.json`) verifies as much without the churn.
- **Stop yours when the session's UI work is done.** Each server holds a monorepo-wide watcher
  and 1-2GB, and one left behind by a finished session keeps costing that.

## Working across dxos and edge

The EDGE worker repo (`dxos/edge`) consumes `@dxos/*` as pinned `pkg.pr.new` builds, so a change here
is invisible there until something publishes it.

- **When both repos are checked out, link locally — never publish to see your own change.** From the
  edge checkout: `pnpm link-packages` (`scripts/link-packages.mjs ../dxos --all --install`) packs this
  workspace and installs it over `file:` entries in the `overrides` of edge's `pnpm-workspace.yaml`. It is faster than a publish round
  trip, depends on no external service, and picks up an export or subpath that does not exist in any
  published build yet — which is exactly the inner loop for a feature spanning both repos.
- Do not dispatch `.github/workflows/pkg-pr-new.yml` to unblock local work. A pinned build is for a
  commit someone else consumes (a catalog bump, edge CI), not for iterating. It publishes `main` once a
  day (06:00 UTC); to bump edge to a commit that landed since, dispatch it first.
- The `file:` overrides live in edge's `pnpm-workspace.yaml` and must not be committed there; edge's
  `CLAUDE.md` covers the undo.
- **Skills edge shares live here.** edge installs them with `npx skills` (recorded in its
  `skills-lock.json`), so change a skill here, never in edge's copy; a skill folder holds no
  repo-specific content (rules go in each repo's `.agents/rules/`). `scripts/skills-sync.ts` reports
  which copies are behind or edited in place, and `.agents/routines/skills-sync.md` acts on it.

## Long-running tasks

**Run every long task in the background.** A repo-wide build, `pnpm install`, a full `:test` sweep,
a repo-wide `oxfmt`, a storybook or dev server — anything expected to run past ~30s — goes in the
background (`run_in_background: true` on the Claude harness), and you keep working while it runs.
A long task held in the foreground freezes the session: the user cannot redirect you, and killing
the run is their only way to regain control — which also abandons whatever the task was verifying.
To wait on a condition, background an `until <check>; do sleep 2; done`; never a foreground `sleep`.
The foreground is for short commands whose result decides your next step.

## Code style

Universal rules. Deeper conventions live in skills — see the pointers below.

- TypeScript, single quotes. Prefer functional style and arrow functions.
- **Prefer Effect over async/Promise.** Raw Promises belong only at platform boundaries —
  dynamic `import()` and browser callback APIs (wrap the latter with `Effect.async`). Use
  `Effect.sleep`/`Effect.gen` instead of `setTimeout`/`async` orchestration. (Exception:
  tests that need real macrotask turns across runtimes — TestClock virtualizes `Effect.sleep`.)
- Relative imports carry the real source extension: `from './module.ts'`, `from './dir/index.ts'`
  (never extensionless, never a `.js` projection) — `tsc` rewrites them on emit via
  `rewriteRelativeImportExtensions`. Enforced by `import/extensions` in `.oxlintrc.json`.
- Import order, blank line between groups:
  builtin → external → @dxos → internal → parent → sibling.
- Prefer named exports; avoid default exports. Use barrel imports.
- **Never leave compatibility re-exports or shims when moving code.** Update
  every call site to the new location in the same change.
- Comments state _why_ the code is necessary (the constraint it satisfies) in
  **one load-bearing clause** — not a multi-sentence essay — end with a period,
  and never narrate history or this conversation. Delete a comment the code
  already makes obvious. Audit added comments in your diff before every commit,
  same as casts. JSDoc every exported declaration and its public members. Full rule → `code-style` skill.
- Prefer ES `#private` over the TypeScript `private` keyword in new code
  (`_private` is fine to keep).
- No single-letter variable names. Remove/update TODOs as you touch them.
- React: arrow-function components, TailwindCSS, named React imports (`useMemo`,
  `type Ref` — not `React.useMemo`); name the ref `forwardedRef`.

Deeper conventions:

- No-cast rule, comment rule (say why, once), namespace-export packages,
  internal-module imports, class-member ordering, options-bag types, overload
  syntax, and test structure → `code-style` skill.
- ECHO objects, queries, schema, Ref/DXN → `echo` skill.
- Effect-TS services, layers, and typed domain errors → `effect` skill.
- React components, theme tokens, and Composer UI primitives → `composer-ui`
  skill.
- Do not use deprecated functions if an alternative is available.
- Prose a human reads — PR bodies, commit messages, walkthroughs, design docs, review
  comments, long chat replies → `readable-prose` skill. Review is the bottleneck; write for
  one pass.
- Text that must be parsed with no help — procedures, runbooks, error messages, prompts,
  tool descriptions, or anything the user asks for in STE / ASD-STE100 →
  `simplified-technical-english` skill (controlled vocabulary, 20/25-word sentence caps,
  and a check script).

## Git & PR workflow

- **Commit messages and PR titles: `scope: description`.** Scope is the
  package or area most affected (e.g. `echo`, `plugin-document`, `release`);
  description is a concise, imperative summary.
- **CI is one workflow, "Check"** — build, test, lint, fmt. A red Check is your
  failure, not pre-existing; fix the root cause on the branch, never merge
  around it. Inspect: `gh run list --branch <branch> --workflow "Check"`, then
  `gh run view <id> --log-failed`.
- **Retry a failed Check job** with `gh run rerun <run-id> --failed`, or `--job <job-id>` for one.
- Commit hygiene → see "Commit nothing silently" in Non-negotiables.
- **A draft PR runs `check` and the node tests**; marking it ready adds the browser, storybook and e2e
  suites, and the merge queue runs them again on top of `main`. Reproduce a browser
  or storybook failure with `moon run <project>:test-storybook` (or `:test-browser`).
- **Every push to a PR runs Check**, a draft included. Batch commits into one push. Merge `main`
  in only to resolve a conflict: the merge queue already tests the PR on top of `main`. To keep
  iterating on a ready PR, convert it back to a draft (`gh pr ready --undo`) and mark it ready when done.
- Creating or landing a PR is a procedure — use the `submit-pr` and `land`
  skills. A PR gets a Composer preview only with the `preview` label, added only on request; when it
  has one, surface the preview URL next to the PR link.
- **Every PR body is built from the `pr-description` skill's templates.** Summary,
  API (every changed contract under its `.mdl` spec component's name, with TypeScript snippets) and
  Safety always; Bugfix, Architecture (diagrams, new cross-component dependencies) and UI
  (screenshots, Autocue videos) whenever they apply, and several can apply at once. This holds for
  every PR an agent opens or edits, whether or not `submit-pr` is in use.
- Consumer-relevant changes need a `.changeset/*.md`: written when opening the
  PR and rewritten before landing, as a summary of the whole PR — see
  [`.agents/instructions/changesets.md`](.agents/instructions/changesets.md)
  for when to add one, which package to name, and bump levels.

## Handing an agent a credential

**Absence is a claim; check it before you make it.** Never report a credential or tool missing (in a reply,
a PR body, a comment) without a direct check: `printenv NAME` presence (`[ -n "$(printenv NAME)" ]`, never the
value) or `command -v tool`. The `SessionStart` environment inventory (`.claude/hooks/env-inventory.sh`) lists every
credential name; when a session starts outside the repo (a parent directory holding several checkouts) that hook does
not run, so run it yourself from the checkout root (`bash <checkout>/.claude/hooks/env-inventory.sh`). A `env | grep` you filtered for one task is not an
inventory.

**In the cloud sandbox, prefer the 1Password CLI.** When `OP_SERVICE_ACCOUNT_TOKEN` is set, read the
credential with `op run` / `op read` before asking the user for anything, since the value then never
passes through the conversation → `1password` skill. **In a local session (no token) never run
`op`** — not even `op whoami` — because each call pops a desktop-app authorization prompt; use the
`.secrets/` flow below instead.

Otherwise, put it in **`.secrets/`** at the repo root — never in the chat. Pasting a token into a
prompt writes it to the transcript permanently; a file can be deleted.

- `.secrets/` is gitignored at every depth. That is default exclusion, not enforcement — `git add -f`
  would still stage a file, so treat "nothing under `.secrets/` is tracked" as an invariant to uphold
  rather than a guarantee git gives you. Verify with `git ls-files | grep -i secret`; the only
  expected hits are `scripts/secrets.mjs` and its edge-compute twin, which are tooling, not
  credentials.
- **The agent creates the empty file** (`umask 077`, `chmod 600`, `KEY=` lines with no value)
  and names its path; **the user pastes the value** (agents cannot sign in or complete an OAuth
  consent). One file per credential.
- **The agent never deletes it.** The file outlives any one task — a review or test that needs it
  re-runs as the work moves — so the user decides when to remove it or revoke the grant.
- Prefer a credential that can be renewed over one that expires mid-task: an OAuth access
  token lasts an hour, so a long task needs the refresh token **plus** the `client_id` and
  `client_secret` it was minted under — a refresh token alone cannot be exchanged.
- Never echo a credential's value back into chat, a log, a commit message, or an error
  report. Read it and use it; leave the file where it is.

Example (Gmail, for the live tag-sync test — see `packages/plugins/plugin-inbox/docs/TAG-SYNC.md`):

Create the file in an editor, not a shell command — an interactive shell records a heredoc's
contents in its history, and a file written before `chmod` is briefly world-readable under the
default umask:

```bash
umask 077
mkdir -p .secrets
${EDITOR:-vi} .secrets/gmail.env   # add client_id / client_secret / refresh_token here
```

Do not paste real credential values into any shell command, and do not paste them into chat.

## Where things live

- **Diagrams, anywhere** — Artifact pages, PR bodies, docs: plugin-illustrator `.dx` renders →
  `drawing-diagrams` skill. This overrides the harness's `artifact-diagramming` skill: never
  hand-author `<svg>` or Mermaid.
- **Reading or changing data in a running Composer** — `DX_HOST` and `dx eval` → `composer-cli` skill
  (`.agents/skills/composer-cli/SKILL.md`).
- **Sharing a spec with the team** — Composer's spec viewer (inline diagrams, decision graph) as a
  commentable Claude Artifact → `sharing-specs` skill (`.agents/skills/sharing-specs/SKILL.md`).
- **Cloud sandbox / Claude Code on the web** — hooks that don't run, missing tooling, and the
  HTTPS egress proxy → `cloud-sandbox` skill (`.agents/skills/cloud-sandbox/SKILL.md`).
- **Sharing a dev server at a public URL (tunnel)** — never tunnel straight to a dev server: it mounts a
  shell route. Use the guarded script → `dev-tunnel` skill (`.agents/skills/dev-tunnel/SKILL.md`).
- **`.agents/`** — everything for and from agents: skills, rules, the project registry,
  reviews, instructions, prompts, routines, sessions and superpowers specs/plans/handoffs.
  There is no `agents/` (no dot); `npx skills` and `.claude/skills` need the dot.
- **Superpowers artifacts** — brainstorming specs, writing-plans plans, and
  handoffs live in **`.agents/superpowers/{specs,plans,handoffs}/`**, NEVER
  `docs/superpowers/`. This **overrides the superpowers plugin's default path**:
  whenever a superpowers skill says to write to or read from `docs/superpowers/…`,
  use `.agents/superpowers/…` instead.
- **Skills** (`.agents/skills/*`) — deep, task-specific how-to. Follow the
  relevant skill for the area you're working in (echo, effect, composer-ui,
  operations, testing, code-style, submit-pr, pr-description, land, …).
- **A status page for a long session** — one Artifact board with questions, goals, PRs and a timeline; you write a
  `SESSION.mdl` and `tools/session-board` makes the page, never hand-written HTML →
  `status-board` skill (`.agents/skills/status-board/SKILL.md`).
- **Writing in Simplified Technical English (ASD-STE100)** — the rules, the approved word
  list, and `scripts/ste_check.py` → `simplified-technical-english` skill
  (`.agents/skills/simplified-technical-english/SKILL.md`).
- **A running app that does not reload while you edit** — a worktree pinned to a commit that serves it, bumped when
  work is ready → `app-runner` skill (`.agents/skills/app-runner/SKILL.md`).
- **Performance** — `perf` skill (`.agents/skills/perf/SKILL.md`). Perf numbers come only from
  `pnpm perf` output (verdict, interval, rounds), never a one-off timing or a devtools recording.
  - Did this change make it faster or slower? `pnpm perf compare --base main --metric '<id>'`.
  - Where does the time go? `pnpm perf summarize`, then `pnpm perf expand <handle>`.
  - Users say X is slow? `pnpm perf capture`, then `pnpm perf scenario new` and `scenario check`.
  - Memory grows, or boot loads too much? The skill's `MEMORY.md` and `BOOT.md`; `pnpm perf gate`
    runs the boot budget locally, the same target CI runs as `moon run composer-app:check-boot-budget`.
  - A node test suite is slow or leaks? `test-perf-leaks` skill.
- **What is failing or flaky, and since which commit** — `pnpm qa failing` and the other reads of the QA service →
  `qa-results` skill (`.agents/skills/qa-results/SKILL.md`).
- **Deployed EDGE logs and traces** — which PostHog project holds which environment, how to query it, and how to line
  it up with an exported Composer log → `observability` skill (`.agents/skills/observability/SKILL.md`).
- **Publishing a package to npm** — first publish of a new package and its trusted publisher via
  `scripts/publish-package.mjs` → `npm-publishing` skill (`.agents/skills/npm-publishing/SKILL.md`).
- **Credentials (API keys, tokens, passwords)** — the `op` CLI in remote sessions only, `.secrets/` otherwise →
  `1password` skill (`.agents/skills/1password/SKILL.md`).
- **Private test fixtures** (real recordings, inboxes) — encrypted in R2, shared with agents via the agents key in
  1Password `eng-dev` → `private-fixtures` skill (`.agents/skills/private-fixtures/SKILL.md`).
- **Flaky test quarantining** — investigating a flaky/red CI run or setting up
  Trunk test uploads → `trunk-quarantine` skill
  (`.agents/skills/trunk-quarantine/SKILL.md`); adding the Trunk MCP server →
  `REPOSITORY_GUIDE.md`.
- **The feature map** (`FEATURES.mdl`) — the top of feature map > spec > review > tasks > code > result;
  carry a feature change down every layer, one commit each → `feature-waterfall` skill
  (`.agents/skills/feature-waterfall/SKILL.md`); `pnpm deus features check` shows where each feature stands.
- **`.mdl` specs** (`PLUGIN.mdl`, `SPEC.mdl`) — the Deus language, and the `## Changelog`
  decision that every spec change must add, attributed to a `user:` or an `agent:` → `mdl` skill
  (`.agents/skills/mdl/SKILL.md`).
- **SQLite schema changes** — adding a migration, creating a new SQLite-backed
  store, or anything under `src/migrations/` →
  [`.agents/projects/sql-migrations/DESIGN.md`](.agents/projects/sql-migrations/DESIGN.md).
  Read it before reaching for Prisma: there is no driver adapter for the
  browser client, which is why the schema is hand-written SQL.
- **Working a task with no questions asked** — `/autonomous [task]` pins a task the
  session must finish against a written definition of done, resolving scope from a
  verbatim log of what the user already said → `autonomous-mode` skill
  (`.agents/skills/autonomous-mode/SKILL.md`); Claude-harness specifics in
  `.claude/CLAUDE.md`.
- **`REPOSITORY_GUIDE.md`** — toolchain setup, prerequisites, and how to run
  apps/services (Composer, Tasks, Docs).
- **`OPS_GUIDE.md`** / **`TROUBLESHOOTING.md`** — operations and common issues.
- **`.claude/CLAUDE.md`** — Claude-harness-specific notes.
- **DXOS runtime APIs** — see the `echo`, `effect`, and `operations` skills.
