---
branch: dm/pensive-curie-0h47cp
commit: de04e03e7873750f0db11b955e8630f5ea25dafc
base: 631f1057bc93f4ad9a5adcc3cc061e46c4b4a509
mode: fast
createdAt: 2026-12-26T17:00:41.649Z
isFinalized: true
groups: 118
rules: [consistent-private-field-convention, deferred-callback-owns-its-context, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, log-fire-and-forget-rejections, mutate-echo-arrays-with-splice, named-durations-and-budgets, namespace-brand-key-prefixing, no-casts, no-module-level-object-caches, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-try-catch-in-effect-code, prefer-branded-types-over-raw-primitives, ref-collections-via-query, structured-logging-not-console, test-asserts-real-behavior, use-context-scoped-cancellation]
reviewId: de04e03e
---

_5 error(s), 27 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- de04e03e-1 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-client-e2e/src/query.test.ts:1
- de04e03e-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-client-e2e/src/query.test.ts:1114
- de04e03e-3 - ignored:pre-existing - no-sleep-in-test - packages/core/echo/echo-client-e2e/src/query.test.ts:1244
- de04e03e-4 - ignored:pre-existing - named-durations-and-budgets - packages/core/echo/echo-client-e2e/src/query.test.ts:1292
- de04e03e-5 - ignored:pre-existing - ref-collections-via-query - packages/core/echo/echo-client-e2e/src/query.test.ts:2228
- de04e03e-6 - ignored:pre-existing - no-retries-or-skips-for-flaky-tests - packages/core/echo/echo-client-e2e/src/query.test.ts:2228
- de04e03e-7 - ignored:pre-existing - test-asserts-real-behavior - packages/core/echo/echo-client-e2e/src/query.test.ts:3647
- de04e03e-8 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-client/src/client/index-query-source-provider.test.ts:50
- de04e03e-9 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/client/index-query-source-provider.test.ts:230
- de04e03e-10 - ignored:pre-existing - no-sleep-in-test - packages/core/echo/echo-client/src/client/index-query-source-provider.test.ts:566
- de04e03e-11 - ignored:pre-existing - prefer-branded-types-over-raw-primitives - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:49
- de04e03e-12 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:189
- de04e03e-13 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:357
- de04e03e-14 - ignored:pre-existing - use-context-scoped-cancellation - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:597
- de04e03e-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:741
- de04e03e-16 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-client/src/core-db/entity-manager.ts:230
- de04e03e-17 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/core-db/entity-manager.ts:422
- de04e03e-18 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-client/src/core-db/entity-manager.ts:566
- de04e03e-19 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/core-db/entity-manager.ts:638
- de04e03e-20 - ignored:pre-existing - deferred-callback-owns-its-context - packages/core/echo/echo-client/src/core-db/entity-manager.ts:1540
- de04e03e-21 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- de04e03e-22 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:260
- de04e03e-23 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:828
- de04e03e-24 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- de04e03e-25 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:1945
- de04e03e-26 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2353
- de04e03e-27 - ignored:pre-existing - namespace-brand-key-prefixing - packages/core/echo/echo-host/src/query/sql/compile.test.ts:93
- de04e03e-28 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/echo/echo-host/src/query/sql/compile.test.ts:135
- de04e03e-29 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-canvas/src/model/legacy-migration.test.ts:162
- de04e03e-30 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/plugins/plugin-canvas/src/model/legacy-migration.ts:338
- de04e03e-31 - resolved - no-sleep-in-test - packages/sdk/client-services/src/internal/spaces/notarization-plugin.test.ts:128
- de04e03e-32 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/client-services/src/internal/spaces/notarization-plugin.ts:199

## Issues

# WARN de04e03e-1 structured-logging-not-console `packages/core/echo/echo-client-e2e/src/query.test.ts:1`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 1-24 (`import * as A from '@automerge/automerge';`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# ERROR de04e03e-2 no-casts `packages/core/echo/echo-client-e2e/src/query.test.ts:1114`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.81. The likeliest place is lines 1114-1137 (`const results = await db.query(source).run();`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-3 no-sleep-in-test `packages/core/echo/echo-client-e2e/src/query.test.ts:1244`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.97. The likeliest place is lines 1244-1267 (`await sleep(20);`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-4 named-durations-and-budgets `packages/core/echo/echo-client-e2e/src/query.test.ts:1292`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.84. The likeliest place is lines 1292-1315 (`test('updated({ after }) with future cutoff returns empty', async () => {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-5 ref-collections-via-query `packages/core/echo/echo-client-e2e/src/query.test.ts:2228`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.83. The likeliest place is lines 2228-2251 (`});`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-6 no-retries-or-skips-for-flaky-tests `packages/core/echo/echo-client-e2e/src/query.test.ts:2228`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.93. The likeliest place is lines 2228-2251 (`});`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-7 test-asserts-real-behavior `packages/core/echo/echo-client-e2e/src/query.test.ts:3647`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.80. The likeliest place is lines 3647-3670 (`expect(updates).toEqual([`, location confidence 0.59). Judged with added `pr, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-8 consistent-private-field-convention `packages/core/echo/echo-client/src/client/index-query-source-provider.test.ts:50`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.80. The likeliest place is lines 50-61 (`describe('IndexQuerySource', () => {`, location confidence 0.07). Judged with added `test` context after a first pass of 0.15. This is a single-shot classifier: confirm against the rule before acting.

# ERROR de04e03e-9 no-casts `packages/core/echo/echo-client/src/client/index-query-source-provider.test.ts:230`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 230-241 (`loaded = { id: objectId } as unknown as Entity.Unknown;`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-10 no-sleep-in-test `packages/core/echo/echo-client/src/client/index-query-source-provider.test.ts:566`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 566-577 (`indexProgress,`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-11 prefer-branded-types-over-raw-primitives `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:49`

System One judges this a likely violation of `prefer-branded-types-over-raw-primitives` (Type a domain value with its existing branded type, not a raw string), p=0.82. The likeliest place is lines 49-66 (`export type ObjectUpdate = {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-12 log-fire-and-forget-rejections `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:189`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.94. The likeliest place is lines 189-212 (`#recordKeys?: { records: readonly QueryService.QueryResult[]; keys: ReadonlyS...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# ERROR de04e03e-13 no-casts `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:357`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.80. The likeliest place is lines 357-380 (`const { results, stalled } = await this._mapRecords(`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-14 use-context-scoped-cancellation `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:597`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.83. The likeliest place is lines 597-620 (`timer ??= setTimeout(onTimer, budget);`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-15 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:741`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 741-764 (`query: QueryAST.Query,`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-16 consistent-private-field-convention `packages/core/echo/echo-client/src/core-db/entity-manager.ts:230`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.87. The likeliest place is lines 230-253 (`#directory: { json: DirectoryJson; text: string } | undefined = undefined;`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# ERROR de04e03e-17 no-casts `packages/core/echo/echo-client/src/core-db/entity-manager.ts:422`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 422-445 (`if (this._branchStore) {`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-18 error-messages-carry-context `packages/core/echo/echo-client/src/core-db/entity-manager.ts:566`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 566-589 (`getObjectCoreById(id: string, { load = true }: GetObjectCoreByIdOptions = {})...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-19 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/core-db/entity-manager.ts:638`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 638-661 (`try {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-20 deferred-callback-owns-its-context `packages/core/echo/echo-client/src/core-db/entity-manager.ts:1540`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.84. The likeliest place is lines 1540-1563 (`this._runtime,`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-21 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.88. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-22 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:260`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.87. The likeliest place is lines 260-283 (`isDeleted: (item: QueryItem) => {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# ERROR de04e03e-23 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:828`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 828-851 (`const serializeItemGroupKey = (item: QueryItem): string => GroupBy.serializeG...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-24 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.84. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-25 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:1945`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.87. The likeliest place is lines 1945-1968 (`log.warn('Vector search is not supported');`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-26 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2353`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 2353-2376 (`const refs = getPropertyReferences(QueryItem.getProperty(item, property));`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-27 namespace-brand-key-prefixing `packages/core/echo/echo-host/src/query/sql/compile.test.ts:93`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.84. The likeliest place is lines 93-116 (`{ [ATTR_PARENT]: EID.make({ entityId: ids.project }) },`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-28 effect-fn-not-hand-wrapped-gen `packages/core/echo/echo-host/src/query/sql/compile.test.ts:135`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 135-154 (`const run = (fixture: Fixture, query: Query.Any) =>`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-29 error-messages-carry-context `packages/plugins/plugin-canvas/src/model/legacy-migration.test.ts:162`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 162-173 (`throw new Error('A legacy drawing has a base canvas.');`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-30 mutate-echo-arrays-with-splice `packages/plugins/plugin-canvas/src/model/legacy-migration.ts:338`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.84. The likeliest place is lines 338-349 (`canvas.layouts = canvas.layouts.filter((ref) => !layouts.some((layout) => lay...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-31 no-sleep-in-test `packages/sdk/client-services/src/internal/spaces/notarization-plugin.test.ts:128`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 128-139 (`);`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN de04e03e-32 no-try-catch-in-effect-code `packages/sdk/client-services/src/internal/spaces/notarization-plugin.ts:199`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 199-210 (`try {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `631f1057bc93f4ad9a5adcc3cc061e46c4b4a509`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 32 violations written to fragments, 496 uncertain, 268 clean, 0 unanswered
- left for an agentic reviewer: 98 batch(es)

```text
requests: 710 (291 verdicts re-asked with context the model requested)
estimated input tokens: 13075153
billed input tokens: 13307639 (cost $0.5589)
measured chars per token: 2.95
```

### Triage

Every `pre-existing` row cites lines this PR does not change. For de04e03e-9 the cited cast predates the PR; the one cast the PR itself had added in that file was removed.
