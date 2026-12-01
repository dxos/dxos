---
branch: dm/jolly-dijkstra-pphgay
commit: 2d03a64c2878d4f3ec2d2ba84c04dc14eb04e477
base: a21812308bc08f4a8d53c4c102368aeabd795241
mode: fast
createdAt: 2026-12-01T10:29:25.023Z
isFinalized: true
groups: 160
rules: [code-not-in-strings, consistent-file-naming-within-folder, effect-fn-not-hand-wrapped-gen, flat-layer-composition, import-as-namespace-is-all-or-nothing, no-bare-ref-schema-alias, no-lint-suppression-to-pass, no-styling-wrapper-divs, operations-resolve-database-from-service, story-for-new-ui-component]
reviewId: 2d03a64c
---

_0 error(s), 11 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 2d03a64c-1 - ignored - consistent-file-naming-within-folder - packages/plugins/plugin-debug/src/samples/email-counts/EmailCountsSpace.test.ts:12
- 2d03a64c-2 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-debug/src/samples/index.ts:1
- 2d03a64c-3 - resolved - operations-resolve-database-from-service - packages/plugins/plugin-script/src/capabilities/create-object.ts:25
- 2d03a64c-4 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/capabilities/create-object.ts:25
- 2d03a64c-5 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-script/src/components/RunOutput/RunOutput.tsx:21
- 2d03a64c-6 - resolved - story-for-new-ui-component - packages/plugins/plugin-script/src/components/RunOutput/RunOutput.tsx:21
- 2d03a64c-7 - ignored - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:49
- 2d03a64c-8 - ignored - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:77
- 2d03a64c-9 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:58
- 2d03a64c-10 - ignored - no-lint-suppression-to-pass - packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:177
- 2d03a64c-11 - resolved - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:100

## Issues

# WARN 2d03a64c-1 consistent-file-naming-within-folder `packages/plugins/plugin-debug/src/samples/email-counts/EmailCountsSpace.test.ts:12`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 12-26 (`describe('Email counts template', () => {`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-2 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-debug/src/samples/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-12 (`export * as ArchitectureSpace from './architecture/ArchitectureSpace.ts';`, location confidence 0.48). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-3 operations-resolve-database-from-service `packages/plugins/plugin-script/src/capabilities/create-object.ts:25`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 25-36 (`const { object } = yield* Operation.invoke(ScriptOperation.CreateScript, { .....`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-4 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/capabilities/create-object.ts:25`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 25-36 (`const { object } = yield* Operation.invoke(ScriptOperation.CreateScript, { .....`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-5 no-styling-wrapper-divs `packages/plugins/plugin-script/src/components/RunOutput/RunOutput.tsx:21`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 21-32 (`export const RunOutput = ({ classNames, output, failed, onClear }: RunOutputP...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-6 story-for-new-ui-component `packages/plugins/plugin-script/src/components/RunOutput/RunOutput.tsx:21`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 21-32 (`export const RunOutput = ({ classNames, output, failed, onClear }: RunOutputP...`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-7 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:49`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 49-60 (`const testLayer = (types: Type.AnyEntity[] = []) =>`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-8 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:77`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.94. The likeliest place is lines 77-82 (`const ECHO = ``, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-9 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:58`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 58-69 (`export const make = (options: Options): Operation.ScriptRunner => ({`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-10 no-lint-suppression-to-pass `packages/plugins/plugin-script/src/runtime/ModuleRunner.ts:177`

System One judges this a likely violation of `no-lint-suppression-to-pass` (Don't add a lint-disable comment to get past a rule; fix what it points at), p=0.81. The likeliest place is lines 177-184 (`const evaluate = (body: string, require: (specifier: string) => unknown, scri...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2d03a64c-11 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:100`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.95. The likeliest place is lines 100-107 (`const ScriptRef = Ref.Ref(Script.Script).annotate({`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Triage

- 2d03a64c-1 ignored: `EmailCountsSpace.test.ts` follows the folder's own `<Name>Space.test.ts` convention (`TriageSpace.test.ts`).
- 2d03a64c-2 ignored: the new line follows the barrel's existing `export * as XSpace` form; the subpath export it needs was added.
- 2d03a64c-3 resolved: `CreateScript` no longer takes `db` (its handler never used it); callers in plugin-script and plugin-devtools updated.
- 2d03a64c-4 ignored: `createObject` is a `(props, options) => Effect` callback the CreateObjectEntry contract defines, not a named Effect function.
- 2d03a64c-5 resolved: `RunOutput` is built from `Layout.Flex` on a `section`/`header` via `asChild`.
- 2d03a64c-6 resolved: `RunOutput.stories.tsx` added (output, failure, empty).
- 2d03a64c-7 ignored: the test layer mirrors compute-runtime's own `script-operations.test.ts` and is parameterised by the types each test registers.
- 2d03a64c-8 ignored: the strings are the script sources the runner under test consumes; source text is its input.
- 2d03a64c-9 resolved: `ModuleRunner.make`'s `run` is `Effect.fnUntraced`.
- 2d03a64c-10 ignored: evaluating the user's compiled module is the runner's purpose; the disable names the rule and the reason.
- 2d03a64c-11 resolved: the Script ref is declared inline on each operation input with its own description.

### System One pass

- model: jev-latest
- base for context: `a21812308bc08f4a8d53c4c102368aeabd795241`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 11 violations written to fragments, 182 uncertain, 878 clean, 0 unanswered
- left for an agentic reviewer: 83 batch(es)

```text
requests: 458 (116 verdicts re-asked with context the model requested)
estimated input tokens: 2237644
billed input tokens: 2056435 (cost $0.0864)
measured chars per token: 3.26
```
