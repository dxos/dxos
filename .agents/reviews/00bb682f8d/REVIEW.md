---
branch: claude/script-plugin-edge-deploy-3bbc64
commit: 00bb682f8df3915a53c7f267ab527ab0b5841c20
base: 6b6ec2e1aea0c8127f44e56792450ae803bcbea9
mode: fast
createdAt: 2026-12-01T15:05:53.966Z
isFinalized: true
groups: 140
rules: [code-not-in-strings, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, named-durations-and-budgets, no-casts, no-retries-or-skips-for-flaky-tests, no-try-catch-in-effect-code, operations-resolve-database-from-service]
reviewId: 00bb682f8d
---

_3 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 00bb682f8d-1 - ignored - no-retries-or-skips-for-flaky-tests - packages/core/compute/edge-compute/src/bundler/bundler.test.ts:50
- 00bb682f8d-2 - ignored - code-not-in-strings - packages/core/compute/edge-compute/src/bundler/bundler.test.ts:98
- 00bb682f8d-3 - ignored - no-casts - packages/core/compute/edge-compute/src/bundler/bundler.ts:112
- 00bb682f8d-4 - ignored - code-not-in-strings - packages/core/compute/edge-compute/src/bundler/bundler.ts:124
- 00bb682f8d-5 - ignored - no-try-catch-in-effect-code - packages/core/compute/edge-compute/src/bundler/bundler.ts:184
- 00bb682f8d-6 - ignored - no-try-catch-in-effect-code - packages/core/compute/edge-compute/src/script-runtime/build.ts:80
- 00bb682f8d-7 - ignored - no-casts - packages/e2e/blade-runner/src/replicants/edge-replicant.ts:118
- 00bb682f8d-8 - resolved - error-messages-carry-context - packages/e2e/blade-runner/src/replicants/edge-replicant.ts:130
- 00bb682f8d-9 - ignored - named-durations-and-budgets - packages/e2e/blade-runner/src/replicants/edge-replicant.ts:202
- 00bb682f8d-10 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/capabilities/compiler.ts:37
- 00bb682f8d-11 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-script/src/util/deploy.ts:21
- 00bb682f8d-12 - ignored - no-casts - packages/plugins/plugin-script/src/util/deploy.ts:49
- 00bb682f8d-13 - ignored - no-try-catch-in-effect-code - packages/plugins/plugin-script/src/util/deploy.ts:73

## Issues

# WARN 00bb682f8d-1 no-retries-or-skips-for-flaky-tests `packages/core/compute/edge-compute/src/bundler/bundler.test.ts:50`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.94. The likeliest place is lines 50-61 (`});`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-2 code-not-in-strings `packages/core/compute/edge-compute/src/bundler/bundler.test.ts:98`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.93. The likeliest place is lines 98-109 (`handler: Effect.fnUntraced(function* ({ data: { from, to } }) {`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 00bb682f8d-3 no-casts `packages/core/compute/edge-compute/src/bundler/bundler.ts:112`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 112-123 (`httpPlugin as any as Plugin,`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-4 code-not-in-strings `packages/core/compute/edge-compute/src/bundler/bundler.ts:124`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.94. The likeliest place is lines 124-135 (`build.onLoad({ filter: /^dxos:entrypoint$/, namespace: 'dxos:entrypoint' }, (...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-5 no-try-catch-in-effect-code `packages/core/compute/edge-compute/src/bundler/bundler.ts:184`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 184-195 (`acc[file.path.replace(outdir + '/', '')] = file.contents;`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-6 no-try-catch-in-effect-code `packages/core/compute/edge-compute/src/script-runtime/build.ts:80`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 80-95 (`const findPackageDir = async (resolveDir: string, name: string): Promise<stri...`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 00bb682f8d-7 no-casts `packages/e2e/blade-runner/src/replicants/edge-replicant.ts:118`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.98. The likeliest place is lines 118-129 (`condition: () => this._client!.spaces.get(response.spaceId as SpaceId),`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-8 error-messages-carry-context `packages/e2e/blade-runner/src/replicants/edge-replicant.ts:130`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 130-141 (`invariant(edgeUrl, 'Edge URL not initialized');`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-9 named-durations-and-budgets `packages/e2e/blade-runner/src/replicants/edge-replicant.ts:202`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.94. The likeliest place is lines 202-208 (`await replicationIsDone.wait({ timeout: 300_000 });`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-10 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/capabilities/compiler.ts:37`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 37-47 (`try: () =>`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-11 operations-resolve-database-from-service `packages/plugins/plugin-script/src/util/deploy.ts:21`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.80. The likeliest place is lines 21-31 (`type DeployScriptProps = {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 00bb682f8d-12 no-casts `packages/plugins/plugin-script/src/util/deploy.ts:49`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 49-60 (`if (!ownerDid) {`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 00bb682f8d-13 no-try-catch-in-effect-code `packages/plugins/plugin-script/src/util/deploy.ts:73`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.93. The likeliest place is lines 73-84 (`});`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `6b6ec2e1aea0c8127f44e56792450ae803bcbea9`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 13 violations written to fragments, 264 uncertain, 549 clean, 0 unanswered
- left for an agentic reviewer: 75 batch(es)

```text
requests: 429 (158 verdicts re-asked with context the model requested)
estimated input tokens: 1930775
billed input tokens: 1819816 (cost $0.0764)
measured chars per token: 3.18
```

### Resolution notes

Only `-8` is on a line this PR wrote; every other finding is on a line already on `main` (checked with `git blame` against the merge-base) or applies a rule to code it does not cover.

- `-1` ignored: the `test.skip('HTTPS Import')` and the `describe.skip` suite predate this PR, which only passes `runtimeUrl` in them.
- `-2` ignored: the template string is the script source the bundler test feeds in, the input under test; unchanged by this PR.
- `-3` ignored: `httpPlugin as any as Plugin` predates this PR. It bridges `esbuild`'s and `esbuild-wasm`'s separately declared `Plugin` types, since the native and WASM bundlers share one plugin; removing it needs a shared plugin type, out of this PR's scope.
- `-4` ignored: the `dxos:entrypoint` contents are the virtual module esbuild loads by design (`onLoad`), unchanged except for a comment.
- `-5`, `-6`, `-13` ignored: not Effect code. The WASM bundler, the runtime builder and `deployScript` call Promise APIs (esbuild, `node:fs`, EDGE HTTP), so the rule's Effect error channel does not apply.
- `-7`, `-9` ignored: the `SpaceId` cast and the `300_000` timeout predate this PR in blade-runner, which no task typechecks.
- `-8` resolved: the invariant names the missing config key, `runtime.services.edge.url`.
- `-10` ignored: `compiler.ts` lines 30-47 are unchanged by this PR.
- `-11` ignored: `deployScript` is a utility its callers hand a database to, not an operation.
- `-12` ignored: the `any` and non-null assertions in `deploy.ts` predate this PR; it changed only the runtime URL lines there.
