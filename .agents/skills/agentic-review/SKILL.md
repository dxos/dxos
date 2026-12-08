---
name: agentic-review
description: >-
  Run the rule-driven agentic code review — discover `rule` blocks in the repo's
  `.mdl` files, prepare per-rule review groups (full project by default; diff-only
  with `--pr-only`), spawn one focused Sonnet subagent per group, then finalize
  the merged diagnostics into a single REVIEW.md. Use when asked to run
  the agentic review, list unresolved review issues, review a branch/PR against
  the repo's `.mdl` rules, or check a diff for known anti-patterns. For the
  built-in bug/quality passes use `/code-review` instead.
  A cheaper first pass with TypeSafe System One (`scripts/system-one.ts`)
  judges most groups and routes only uncertain ones to subagents. A per-PR
  review — including one prompted by the advisory `Agentic Review` CI check —
  is `scripts/fast.ts` alone: System One (Jev) only, never subagents. The
  periodic full-repo review is the opposite: subagents only, never System One,
  since subagents bill plan usage and System One bills per token (capped at $5 a run).
---

# Agentic Review

A harness that checks the tree against **`rule` blocks defined in `.mdl` files** —
semantic rules a linter can't express ("prefer subscribing to events over polling
in tests"). Each rule is applied by a focused LLM subagent, scoped to one rule
over a bounded set of files, so the reviewer stays cheap and on-task.
**Default:** full-project first pass when there is no prior review (and for any
**new** rule never covered by a prior finalized run); later runs are incremental.
**`--pr-only`:** diff-only against the last review or merge-base with main.
**Claude drives the loop**: prepare → spawn subagents → finalize.

> **Per-PR review = `fast.ts` only.** When the review is for a PR — the `Agentic Review` CI
> check failed, its summary asks for a review, or you are adding the review a PR is expected to
> carry — run `bun .agents/skills/agentic-review/scripts/fast.ts` and stop there (see
> [PR mode](#pr-mode-fast-review--ci)). Do not run the subagent workflow below, do not spawn
> subagents for the pairs System One left uncertain, and do not follow up on `system-one: off`
> rules. The full workflow is only for when the user explicitly asks for a full or subagent review,
> or when `fast.ts` refuses a PR whose predicted cost is over the ceiling below.

> **Full-repo review = subagents only.** The periodic full-repo scan (the scheduled routine, or
> any `prepare.ts` run without `--pr-only` whose base is `full`) skips step 2b: do not run
> `system-one.ts` on it. Subagents come with plan usage; System One is billed per token, and a
> full-repo pass costs far more than a PR. Prepare, spawn one Sonnet subagent per group (step 2),
> finalize.

> **System One spend ceiling: $5 a run.** `system-one.ts` (and `fast.ts`, which calls it) plans the
> run without the API first and predicts its cost as twice round one — round two asks at most the
> pairs round one did, each with one more context kind. A prediction over `--max-cost` (default
> `5`, USD) is refused before any call (exit 2); a request that would take the estimated spend past
> it mid-run is not sent, and its pairs are listed as unanswered. Never raise `--max-cost` on your
> own — only when a human approved that spend. A refused PR review goes to subagents instead.

The scripts are TypeScript run directly with Bun (`bun <script>.ts`, no build step), import
nothing beyond `node:*` and `bun:*`, and can also be run by hand. Tests:
`bun test ./.agents/skills/agentic-review`.

## Layout

```text
.agents/skills/agentic-review/
  scripts/prepare.ts      # discover rules, resolve base, group, write the store
  scripts/finalize.ts     # merge fragments → REVIEW.md (index, issues, appendix)
  scripts/unresolved.ts   # re-print unresolved issues across all runs
  scripts/system-one.ts   # cheap first pass with TypeSafe System One; routes the rest onward
  scripts/fast.ts         # PR mode: prepare --fast → System One → finalize; supersedes older PR stores
  scripts/check-pr.ts     # CI: a finalized review exists, issues addressed, drift ≤ 20%
  lib/system-one/          # budget, source segmentation, context fetchers, questions, checker
  lib/                     # mdl, frontmatter, git, discovery, diagnostics, resolution, review-doc, store, supersede
.agents/rules/             # this repo's own rules (outside the skill, see below)
```

**One engine, many repos.** This skill's canonical copy is
[`dxos/dxos:.agents/skills/agentic-review`](https://github.com/dxos/dxos/blob/main/.agents/skills/agentic-review); other repos install it
with `npx skills add dxos/dxos --skill agentic-review`, which records it in `skills-lock.json`. The
skill folder holds only the engine, so it is identical everywhere: each repo keeps its rules in its
own `.mdl` files (`.agents/rules/` for the repo-wide ones), never inside the skill, because a
reinstall replaces the whole folder. In a repo that installed the skill, do not edit it in place:
change it in `dxos/dxos` first, then update the copy. `scripts/skills-sync.ts` in `dxos/dxos`
detects a copy that was edited in place and produces the patch to take upstream.

Rules are **`rule` blocks** inside `.mdl` documents (the repo's structured
markdown format; see [`core.mdl`](https://github.com/dxos/dxos/blob/main/packages/reflect/deus/lang/core.mdl)). A `.mdl` file can
define many things — `type`, `feat`, `test`, and so on — and a `rule` is just one
more block type. The harness scans every `.mdl` file, extracts the `rule` blocks,
and ignores the rest, so descriptor documents (a spec, a plugin descriptor) define no
rules and are passed over. Put rules wherever they belong — colocated in a
package's `.mdl`, or in a shared document like `.agents/rules/non-negotiables.mdl`. The
run store lives at `.agents/reviews/<short-sha>/` (slug = `git rev-parse --short
HEAD`). Prepare writes STAGING.md / groups for the subagent loop; finalize keeps
only `REVIEW.md` and deletes the intermediates. A finalized `REVIEW.md` is, in order:
frontmatter, a counts line, `## Index` (the issue ledger), `## Issues` (one diagnostic
each) and `## Appendix` (how the run was made — System One stats, notes; never parsed).
`.gitattributes` marks the store `linguist-generated`, so GitHub collapses it in PR diffs.

## Workflow

### 1. Prepare

```sh
bun .agents/skills/agentic-review/scripts/prepare.ts
# PR / diff-only (previous default):
bun .agents/skills/agentic-review/scripts/prepare.ts --pr-only
```

It prints the STAGING.md / REVIEW.md paths, the resolved base (`full` or a
commit), the mode, and the **group count** plus a per-group line
(`NN  <rule-id>  (<n> files, full|delta)`). Read the group count — it is exactly
how many subagents to spawn. If the count is `0`, nothing matched; report clean
and stop. Prepare **errors** if the working tree is dirty or
`.agents/reviews/<short-sha>/` already exists — commit first, then stage.

Useful flags: `--chunk=<N>` (max files per group when uncapped, default 15),
`--max-groups=<N>` (cap total groups, default 20; spreads all matched files
across the budget by growing chunk sizes; `0` = unlimited), `--pr-only` (diff
against last review or merge-base with main), `--base=<ref>` (override the diff
base for delta rules), `--main=<ref>` (main-like ref for `--pr-only` fallback),
`--slug=<slug>` (override the store dir name).

### 2. Spawn one Sonnet subagent per group

Spawn the groups **in parallel**, one Task per group, on the **Sonnet** model.
Give each subagent its group number and the store path. Prompt template:

> You are reviewing code against a single rule. Read the group section
> `## Group <NN>` in `<STORE>/STAGING.md`: it contains the rule's instructions,
> severity, and the exact list of files to review.
>
> Review **only** the listed files, and **only** against that one rule — no
> general review, no style opinions outside the rule. For each genuine violation,
> append a diagnostic to `<STORE>/groups/<NN>.md` in exactly this format:
>
> ```text
> # WARN `path/to/file.ts:42:7`
>
> One short paragraph: what the violation is and the concrete fix, referencing
> the rule. Column is optional.
> ```
>
> Use the rule's severity (`WARN` or `ERROR`) in the header. If a file is clean,
> write nothing for it. Do not edit any file other than your `groups/<NN>.md`
> fragment. Do not run the finalize step.

### 2b. Or: a System One pass first (diff reviews only)

Only for a `--pr-only` / `--fast` store. Never for a full-project store: that review is the
subagent workflow above (see the callout at the top).

`scripts/system-one.ts` answers the same groups with TypeSafe System One, a
decision model that returns calibrated probabilities for typed questions. It is
orders of magnitude cheaper than a subagent (input tokens only, $0.042 per
million) but cannot explore, so each rule's `context` field decides what it is
shown. Needs `TYPESAFE_API_KEY`: use it from the shell when it is already exported (check that it
is set before calling it missing, as [PR mode](#pr-mode-fast-review--ci) shows). Otherwise it is
`op://eng-dev/ai.typesafe/credential` in 1Password (see the `1password` skill).

```sh
bun .agents/skills/agentic-review/scripts/prepare.ts --pr-only
bun .agents/skills/agentic-review/scripts/system-one.ts --dry-run   # plan and predict cost only
bun .agents/skills/agentic-review/scripts/system-one.ts             # fill the newest prepared store
```

How it works:

- **Batched per file.** Every rule matching a file is asked in one call, grouped
  by declared context so each state carries only what its rules need. Files too
  large for the 32k-token state limit are split into windows.
- **Two rounds.** Round one asks each rule's verdict (a probability) and which one
  missing context kind would most change it. Round two re-asks uncertain verdicts
  with that kind fetched, which is how a model that cannot explore asks for more,
  and locates every verdict worth reporting by choosing a segment of the file.
- **Triage, not a final judge.** A verdict at or above `--threshold` (0.8) becomes
  a diagnostic in `groups/NN.md`. One under the threshold but at or above both
  `--uncertain` (0.15) and its rule's median across the run plus `--lift` (0.15)
  is uncertain; subjective rules score middling on almost any file, and the
  relative bound keeps them from flooding the follow-ups. The run's model,
  thresholds and cost go into the REVIEW.md appendix; the follow-ups — the
  uncertain pairs regrouped into batches of one rule each, beside the groups whose
  rule is `system-one: off` — are only printed, since they steer this run alone.
  **Spawn one subagent per printed line**, then finalize as usual. Every verdict
  is kept in `system-one.json`, a local dump that is gitignored and never committed.
- **Scale.** A 202-file change against about a hundred rules took under four
  minutes and $2.73, reported 312 violations and routed 13% of pairs onward
  ([`TRIAL.md`](https://github.com/dxos/dxos/blob/main/.agents/projects/architecture-rules/TRIAL.md)).
- **Cost ceiling.** `--max-cost=<usd>` (default 5): predicted from the plan before any call, and
  enforced per request while running. Over it, the run is refused with exit 2.
- **Failures.** A request that fails leaves its pairs unanswered, and they are
  listed for follow-up like uncertain ones. An account failure (401, 402, 403:
  a bad key or no credits) stops the run at once, since every request would fail
  alike.
- **Probe mode** judges named files without a store:
  `system-one.ts --file=<path> [--rule=<id>]`, printing each verdict, its
  location and any context the model asked for.

Calibration against the hunks the mined rules cite is in
[`CALIBRATION.md`](https://github.com/dxos/dxos/blob/main/.agents/projects/architecture-rules/dataset/CALIBRATION.md): rules a reader can
judge from the code alone separate cleanly, and rules that depend on context do
only when that context is fetched.

### 3. Finalize

After all subagents finish:

```sh
bun .agents/skills/agentic-review/scripts/finalize.ts --slug=<slug>
bun .agents/skills/agentic-review/scripts/finalize.ts --all --force   # re-stamp existing runs
```

(With no `--slug`/`--dir`/`--all`, it finalizes the most recently modified pending
run.) It parses every `groups/NN.md`, merges diagnostics into `REVIEW.md`
(sorted by file then line, deduped), stamps each issue with a stable id
`<review_id>-<seq>`, writes the `## Index` with every issue as `unresolved`,
sets `isFinalized: true`, **deletes** `STAGING.md` / `groups.json` / `groups/`,
and prints counts by severity. `--force` re-finalizes an already-finalized run;
`--all` walks every store under `.agents/reviews/`.

Finalized diagnostic header form:

```text
# ERROR e8ad2af114-1 no-casts `packages/foo/bar.ts:42`

Body…
```

### 4. Report

Summarize the finalized `REVIEW.md` to the user: error/warning counts and the
notable findings. Link the `REVIEW.md` path.

### 5. Address issues (the index)

Each run's `REVIEW.md` opens with a `## Index` ledger — one bullet per issue:

```text
- e8ad2af114-1 - unresolved - no-casts - packages/foo/bar.ts:42:7
- e8ad2af114-2 - resolved - harness-script-hygiene - .agents/skills/…/store.ts:99
- e8ad2af114-3 - ignored:pre-existing - no-sleep-in-test - packages/foo/x.test.ts:12
```

Fields: `<id> - <status> - <ruleId> - <file:line[:col]>`. Statuses:
`unresolved` | `resolved` | `ignored:<reason>`. Finalize seeds every issue as
`unresolved`. Agents update the status field in place as they fix or dismiss
findings (do not delete a diagnostic to clear an issue — flip the status instead).
The index holds only these bullets; a rationale or other note goes under
`## Appendix`, or the index stops parsing.

A dismissal must name its reason — pick exactly one (`IGNORE_REASONS` in `lib/resolution.ts`):

| Reason           | Use when                                                                 |
| ---------------- | ------------------------------------------------------------------------ |
| `false-positive` | The finding is wrong: the code does not break the rule.                  |
| `pre-existing`   | The code predates this change; the PR did not introduce it.              |
| `out-of-scope`   | Real, but belongs in a separate change.                                  |
| `intentional`    | A deliberate exception: the rule's constraint does not hold here.        |
| `duplicate`      | Another index row already reports the same problem.                      |
| `other`          | None of the above. Add an appendix note that names the issue id and why. |

An unknown reason makes the index unparseable. Bare `ignored` (the pre-reason form) still
parses so old stores stay readable, but `check-pr.ts` rejects it in a PR's own stores, as it
does an `ignored:other` row whose id the appendix never mentions.

### 6. List unresolved issues

Re-print every unresolved issue across **all** finalized runs (not just the
latest):

```sh
bun .agents/skills/agentic-review/scripts/unresolved.ts
bun .agents/skills/agentic-review/scripts/unresolved.ts --path=packages/foo
bun .agents/skills/agentic-review/scripts/unresolved.ts --rule=no-casts
bun .agents/skills/agentic-review/scripts/unresolved.ts --path='**/foo.ts' --rule=no-sleep-in-test
```

`--path` is a substring match, or a glob when it contains `*`/`?`. `--rule` is an
exact rule id. Runs with no index rows are skipped.

## PR mode (fast review + CI)

Every PR is expected to carry a review of its own change. The author or agent runs it; CI
only checks the committed store, so CI needs no API key and spends nothing.

```sh
[ -n "$(printenv TYPESAFE_API_KEY)" ] && echo exported || echo unset   # check the environment first
bun .agents/skills/agentic-review/scripts/fast.ts            # key already exported
TYPESAFE_API_KEY='op://eng-dev/ai.typesafe/credential' op run -- bun .agents/skills/agentic-review/scripts/fast.ts  # only with OP_SERVICE_ACCOUNT_TOKEN set
bun .agents/skills/agentic-review/scripts/fast.ts --dry-run  # plan and price only
```

`fast.ts` is prepare `--fast` → `system-one.ts` → finalize, with no subagents. What System One
is unsure of, and `system-one: off` rules, are counted in the appendix and left unreviewed —
that is the intended trade, not a gap to fill: a PR review, and in particular one the CI check
asked for, never spawns subagents for them. Only an explicit request from the user for a full
review runs the subagent workflow above. Then fix or dismiss each issue, set its index row to
`resolved` or `ignored:<reason>`, and commit the store with the fixes.

- **One store per PR.** `fast.ts` reviews the whole PR diff from its merge-base with main, then
  deletes every earlier `mode: fast` store the PR added; commit those deletions with the new
  store. A full or `--pr-only` store stays, because it also judged rules a fast run skips.
  - An `ignored` row carries into the new index, reason included, when its rule and location match, or its rule
    and file when that pair is unique on both sides. A `resolved` finding raised again is a
    regression, so it stays `unresolved`.
  - An earlier store whose index does not parse stops the run before it reviews anything, so its
    dismissals are never dropped unseen.
  - `--base=<ref>` reviews less than the whole PR, so it keeps every earlier store.
- **Changed files ignore merges.** `--pr-only` / `--fast` review only files a non-merge commit
  on HEAD's first-parent line touched and that still differ from the base, so a merge from
  main — and the conflict resolution inside it — brings nothing into the review. `--pr-only`
  starts from a prior review only if it was made on this branch (not already on main).
- **CI (`.github/workflows/agentic-review.yml`, advisory — never a required check).**
  `check-pr.ts` fails when the PR's diff adds no finalized review store, when any issue in
  those stores is still `unresolved` or ignored without a reason, or when drift exceeds 20%:
  `LOC(non-merge first-parent commits since the newest review) / LOC(diff merge-base..HEAD)`,
  both without lockfiles, `linguist-generated` paths, binaries and `.agents/reviews/`. A PR
  that changes only such files passes without a review. Its failure message tells the agent
  to run `fast.ts`; reproduce locally with `node .agents/skills/agentic-review/scripts/check-pr.ts`.
- **Cost.** Jev bills input tokens only, $0.042 per million — about 2,800 tokens and
  $0.0001–0.00016 per file × rule pair in the trials (`TRIAL.md`), so a typical PR costs cents.
  `fast.ts --dry-run` prints the predicted cost; past the $5 ceiling (`--max-cost`) the run is
  refused, and the PR is reviewed with subagents instead.

## Authoring a rule

A rule is a ` ```mdl ` fenced block of type `rule` in any `.mdl` document. The
header is `rule <id>: <title>`; the body is instruction prose followed by a few
fields:

````markdown
```mdl
rule no-sleep-in-test: No sleep in tests
  Prose instructions for the subagent — say what to flag and what NOT to flag.
  Use inline `code`, not fenced blocks (the rule already lives inside a fence).
  scope: repo
  files:
    - packages/**/*.test.ts
  grep: sleep|setTimeout
  severity: warn
```
````

- **`files`** — one glob or a list; matched against the project (default) or the
  changed set (`--pr-only` / incremental).
- **`scope`** — `dir` (default) resolves globs relative to the `.mdl` file's
  directory, so a package rule targets its own tree; `repo` resolves from the
  repo root (used by the rules in `.agents/rules/`).
- **`grep`** — an optional JS-regex pre-filter tested against file contents; a
  file is reviewed only if it matches. Omit to review every selected file the
  globs hit. Values are literal (no YAML quoting) — write `grep: @dxos/`, not
  `grep: "@dxos/"`.
- **`severity`** — `warn` | `error` (default `warn`), authoritative from the rule
  (deterministic). `finalize.ts` stamps every diagnostic in a group with the
  rule's severity from the run manifest, so a subagent's header cannot change it.
- **`unit`** — `file` (default) judges each matched file on its own; `pr` judges
  the change set once, for rules about what a change adds or leaves behind across
  files (an old path left beside its replacement, a diff wider than its purpose).
- **`context`** — what a non-agentic checker must be shown beside the code, as a
  list: `diff`, `imports`, `importers`, `siblings`, `package`, `public-api`,
  `similar`, `test`, `pr` (table in
  [`DESIGN.md`](https://github.com/dxos/dxos/blob/main/.agents/projects/architecture-rules/DESIGN.md)). Declare the smallest set a
  reader who cannot open other files needs; leave it out when the file is enough.
- **`system-one`** — `on` (default) | `off`. `off` when no fetcher can supply what
  the rule needs, so only an agentic reviewer applies it.
- **`question`** — optional literal yes/no question ("yes" means violated) that
  replaces the default for the System One checker, for prose a literal reader
  would misapply.

A document that uses the `rule` type should declare it in an `## Extensions`
section (`` `rule` `` → `org.dxos.mdl.rule@1.0`); see
`.agents/rules/non-negotiables.mdl` for a complete example with an inline `ext`
definition.

## Notes

- **Default is full then incremental.** With no finalized ancestor review, every
  rule scans git-visible files matching its globs (`base: full`). After that,
  known rules review only the delta since the newest finalized ancestor; a **new**
  rule (absent from prior runs' `rules:` / `groups.json`) still gets a one-time
  full-project pass. Pass `--pr-only` for the old diff-only behaviour (last
  review or merge-base with `origin/main`).
- **Issue tracking** lives in each run's `REVIEW.md` index; `unresolved.ts` aggregates
  open items. Prefer flipping status over deleting diagnostics from REVIEW.md.
- **Legacy stores.** A store with a separate `RESOLUTION.md` / `SYSTEM-ONE.md` still
  reads; `finalize.ts --slug=<slug> --force` folds them into `REVIEW.md` (unparseable
  ledger lines land in the appendix as notes) and deletes them.
- **PR-comment posting** from `finalize.ts` is a later phase; today finalize
  writes `REVIEW.md` only.
