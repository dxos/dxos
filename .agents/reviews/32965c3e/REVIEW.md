---
branch: dm/quirky-brown-24nxa4
commit: 32965c3e14c00f5874eaa75dcc35b5d77639e598
base: a1a3da6a46bbf44af666424fe158279907181805
mode: fast
createdAt: 2026-12-10T19:08:07.704Z
isFinalized: true
groups: 175
rules: [code-not-in-strings, diff-scoped-to-pr-purpose, inline-obj-parent, isolate-benchmark-setup-and-flaky-tests, named-durations-and-budgets, no-casts, no-sleep-in-test, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, structured-logging-not-console, use-context-scoped-cancellation]
reviewId: 32965c3e
---

_2 error(s), 20 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 32965c3e-1 - ignored:false-positive - diff-scoped-to-pr-purpose - packages/common/keys/src/keys.workerd.test.ts:5
- 32965c3e-2 - ignored:pre-existing - no-casts - packages/core/compute/agent-code-mode/src/WorkerdSandbox.workerd.test.ts:128
- 32965c3e-3 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerdSandbox.workerd.test.ts:319
- 32965c3e-4 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-code-mode/src/WorkerdSandbox.workerd.test.ts:391
- 32965c3e-5 - ignored:pre-existing - no-trivial-wrappers-over-official-apis - packages/core/echo/echo-client-e2e/src/bench-score/cli.ts:25
- 32965c3e-6 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-client-e2e/src/bench-score/cli.ts:90
- 32965c3e-7 - ignored:pre-existing - inline-obj-parent - packages/core/echo/echo-client-e2e/src/deletion.bench.ts:33
- 32965c3e-8 - ignored:pre-existing - isolate-benchmark-setup-and-flaky-tests - packages/core/echo/echo-client-e2e/src/echo.bench.ts:54
- 32965c3e-9 - ignored:pre-existing - named-durations-and-budgets - packages/core/echo/echo-client-e2e/src/query-executor.bench.ts:61
- 32965c3e-10 - ignored:pre-existing - use-context-scoped-cancellation - packages/core/echo/echo-client-e2e/src/query-executor.bench.ts:215
- 32965c3e-11 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-client-e2e/src/query-executor.bench.ts:281
- 32965c3e-12 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-client-e2e/src/query-materialization.bench.ts:137
- 32965c3e-13 - ignored:pre-existing - named-durations-and-budgets - packages/core/echo/echo-client-e2e/src/query-materialization.bench.ts:244
- 32965c3e-14 - ignored:pre-existing - named-durations-and-budgets - packages/core/echo/echo-client-e2e/src/query-queue.bench.ts:112
- 32965c3e-15 - ignored:pre-existing - isolate-benchmark-setup-and-flaky-tests - packages/core/echo/echo-client-e2e/src/sqlite.bench.ts:75
- 32965c3e-16 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/automerge/automerge-host.ts:599
- 32965c3e-17 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/automerge/automerge-host.ts:1832
- 32965c3e-18 - ignored:pre-existing - isolate-benchmark-setup-and-flaky-tests - packages/core/echo/echo-native/src/testing/echo.bench.ts:66
- 32965c3e-19 - ignored:pre-existing - isolate-benchmark-setup-and-flaky-tests - packages/core/echo/echo-sqlite/src/testing/echo.bench.ts:62
- 32965c3e-20 - ignored:pre-existing - structured-logging-not-console - packages/sdk/app-graph/src/AppGraph.bench.ts:91
- 32965c3e-21 - ignored:pre-existing - structured-logging-not-console - packages/sdk/client-e2e/src/space-archive-queries.bench.ts:55
- 32965c3e-22 - ignored:pre-existing - named-durations-and-budgets - packages/sdk/client-e2e/src/space-archive-queries.bench.ts:99

## Issues

# WARN 32965c3e-1 diff-scoped-to-pr-purpose `packages/common/keys/src/keys.workerd.test.ts:5`

System One judges this a likely violation of `diff-scoped-to-pr-purpose` (Keep a diff scoped to what the PR says it does; drop unrelated or accidental hunks), p=0.82. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 32965c3e-2 no-casts `packages/core/compute/agent-code-mode/src/WorkerdSandbox.workerd.test.ts:128`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 128-139 (`const setup = () => {`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-3 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerdSandbox.workerd.test.ts:319`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.87. The likeliest place is lines 319-330 (`await run(``, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-4 no-sleep-in-test `packages/core/compute/agent-code-mode/src/WorkerdSandbox.workerd.test.ts:391`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.88. The likeliest place is lines 391-402 (`test('an abandoned evaluation cannot write after its budget', async () => {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-5 no-trivial-wrappers-over-official-apis `packages/core/echo/echo-client-e2e/src/bench-score/cli.ts:25`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.81. The likeliest place is lines 25-45 (`scoreMeasurements,`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-6 structured-logging-not-console `packages/core/echo/echo-client-e2e/src/bench-score/cli.ts:90`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.87. The likeliest place is lines 90-101 (`const markdown = renderReport('ECHO benchmarks', report);`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-7 inline-obj-parent `packages/core/echo/echo-client-e2e/src/deletion.bench.ts:33`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.96. The likeliest place is lines 33-44 (`const addChild = (parent: Obj.Any, name: string): TestSchema.Person => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-8 isolate-benchmark-setup-and-flaky-tests `packages/core/echo/echo-client-e2e/src/echo.bench.ts:54`

System One judges this a likely violation of `isolate-benchmark-setup-and-flaky-tests` (Move one-time setup out of the measured block; isolate flaky tests, never downgrade to reporting-only), p=0.80. The likeliest place is lines 54-65 (`seedPromise = (async () => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-9 named-durations-and-budgets `packages/core/echo/echo-client-e2e/src/query-executor.bench.ts:61`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.84. The likeliest place is lines 61-70 (`const MEMORY_ITERATIONS = 3;`, location confidence 0.38). Judged with added `siblings` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-10 use-context-scoped-cancellation `packages/core/echo/echo-client-e2e/src/query-executor.bench.ts:215`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.83. The likeliest place is lines 215-226 (`const measureMemory = async (label: string, work: () => Promise<void>): Promi...`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-11 structured-logging-not-console `packages/core/echo/echo-client-e2e/src/query-executor.bench.ts:281`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 281-292 (`console.log(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-12 structured-logging-not-console `packages/core/echo/echo-client-e2e/src/query-materialization.bench.ts:137`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.85. The likeliest place is lines 137-143 (`console.log(`Stored changes held per result:\n${held.join('\n')}\n`);`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-13 named-durations-and-budgets `packages/core/echo/echo-client-e2e/src/query-materialization.bench.ts:244`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.90. The likeliest place is lines 244-248 (`describe('query materialization', { tags: ['manual'], timeout: 600_000 }, () ...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-14 named-durations-and-budgets `packages/core/echo/echo-client-e2e/src/query-queue.bench.ts:112`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.91. The likeliest place is lines 112-123 (`describe('query queue', { tags: ['manual'], timeout: 300_000 }, () => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-15 isolate-benchmark-setup-and-flaky-tests `packages/core/echo/echo-client-e2e/src/sqlite.bench.ts:75`

System One judges this a likely violation of `isolate-benchmark-setup-and-flaky-tests` (Move one-time setup out of the measured block; isolate flaky tests, never downgrade to reporting-only), p=0.80. The likeliest place is lines 75-86 (`test('insert', async ({ bench }) => {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 32965c3e-16 no-casts `packages/core/echo/echo-host/src/automerge/automerge-host.ts:599`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 599-622 (`this._collectionSynchronizer.peerCollectionStateUpdated.on(this._ctx, ({ coll...`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-17 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/automerge/automerge-host.ts:1832`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 1832-1855 (`}`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-18 isolate-benchmark-setup-and-flaky-tests `packages/core/echo/echo-native/src/testing/echo.bench.ts:66`

System One judges this a likely violation of `isolate-benchmark-setup-and-flaky-tests` (Move one-time setup out of the measured block; isolate flaky tests, never downgrade to reporting-only), p=0.80. The likeliest place is lines 66-77 (`seedPromise = (async () => {`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-19 isolate-benchmark-setup-and-flaky-tests `packages/core/echo/echo-sqlite/src/testing/echo.bench.ts:62`

System One judges this a likely violation of `isolate-benchmark-setup-and-flaky-tests` (Move one-time setup out of the measured block; isolate flaky tests, never downgrade to reporting-only), p=0.81. The likeliest place is lines 62-73 (`seedPromise = (async () => {`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-20 structured-logging-not-console `packages/sdk/app-graph/src/AppGraph.bench.ts:91`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.82. The likeliest place is lines 91-100 (`const actions = registry.get(graph.actions(`${ROOT}/o0`));`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-21 structured-logging-not-console `packages/sdk/client-e2e/src/space-archive-queries.bench.ts:55`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.82. The likeliest place is lines 55-68 (`const openArchive = async (path: string): Promise<Space> => {`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 32965c3e-22 named-durations-and-budgets `packages/sdk/client-e2e/src/space-archive-queries.bench.ts:99`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.84. The likeliest place is lines 99-110 (`const burst = async (space: Space, queries: readonly Query.Any[], awaited: nu...`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a1a3da6a46bbf44af666424fe158279907181805`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 22 violations written to fragments, 272 uncertain, 1049 clean, 0 unanswered
- left for an agentic reviewer: 94 batch(es)

```text
requests: 595 (116 verdicts re-asked with context the model requested)
estimated input tokens: 5591072
billed input tokens: 5494526 (cost $0.2308)
measured chars per token: 3.05
```
