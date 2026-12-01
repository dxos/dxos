---
branch: dm/jolly-dijkstra-pphgay
commit: 60f103691e8abcaeba7306c1f8984deaf3a58056
base: a21812308bc08f4a8d53c4c102368aeabd795241
mode: fast
createdAt: 2026-12-01T10:41:29.429Z
isFinalized: true
groups: 163
rules: [code-not-in-strings, consistent-file-naming-within-folder, effect-fn-not-hand-wrapped-gen, flat-layer-composition, import-as-namespace-is-all-or-nothing, no-bare-ref-schema-alias, no-casts, no-lint-suppression-to-pass]
reviewId: 60f10369
---

_1 error(s), 8 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 60f10369-1 - ignored - consistent-file-naming-within-folder - packages/plugins/plugin-debug/src/samples/email-counts/EmailCountsSpace.test.ts:12
- 60f10369-2 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-debug/src/samples/index.ts:1
- 60f10369-3 - resolved - no-casts - packages/plugins/plugin-script/src/hooks/useCreateAndDeployScriptTemplates.ts:40
- 60f10369-4 - ignored - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:49
- 60f10369-5 - ignored - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:77
- 60f10369-6 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:130
- 60f10369-7 - ignored - no-lint-suppression-to-pass - packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:187
- 60f10369-8 - ignored - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:15
- 60f10369-9 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-script/src/types/ScriptOperation.ts:1

## Issues

# WARN 60f10369-1 consistent-file-naming-within-folder `packages/plugins/plugin-debug/src/samples/email-counts/EmailCountsSpace.test.ts:12`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 12-26 (`describe('Email counts template', () => {`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-2 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-debug/src/samples/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.90. The likeliest place is lines 1-12 (`export * as ArchitectureSpace from './architecture/ArchitectureSpace.ts';`, location confidence 0.48). Judged with added `importers` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60f10369-3 no-casts `packages/plugins/plugin-script/src/hooks/useCreateAndDeployScriptTemplates.ts:40`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 40-51 (`scriptTemplates.map(async (template) => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-4 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:49`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 49-60 (`const testLayer = (types: Type.AnyEntity[] = []) =>`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-5 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:77`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.93. The likeliest place is lines 77-82 (`const ECHO = ``, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-6 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:130`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 130-141 (`const runModule = (`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-7 no-lint-suppression-to-pass `packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:187`

System One judges this a likely violation of `no-lint-suppression-to-pass` (Don't add a lint-disable comment to get past a rule; fix what it points at), p=0.82. The likeliest place is lines 187-194 (`const evaluate = (body: string, require: (specifier: string) => unknown, scri...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-8 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:15`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.94. The likeliest place is lines 15-18 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60f10369-9 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-script/src/types/ScriptOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-14 (`import * as Schema from 'effect/Schema';`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a21812308bc08f4a8d53c4c102368aeabd795241`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 206 uncertain, 968 clean, 0 unanswered
- left for an agentic reviewer: 88 batch(es)

```text
requests: 513 (143 verdicts re-asked with context the model requested)
estimated input tokens: 2517716
billed input tokens: 2317266 (cost $0.0973)
measured chars per token: 3.26
```

### Triage

- 60f10369-3: the cast is gone; `Template.id` is now the union of template ids, so it type-checks without one.
- 60f10369-6: `runModule` is now `Effect.fnUntraced`.
- 60f10369-8: `FunctionRef` predates this PR and serves only the deploy operations; out of scope here.
- 60f10369-9: false positive: `ScriptOperation.ts` carries the directive, and its barrel re-exports it as `ScriptOperation`.
