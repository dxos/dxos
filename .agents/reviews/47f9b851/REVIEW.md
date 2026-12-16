---
branch: dm/modest-gates-kosk1w
commit: 47f9b85135ba60b72525ad2ac0854b8b8fc4a83e
base: 98f93bca810d7b4173f036d1ce63ef468f2fa1a5
mode: fast
createdAt: 2026-12-11T11:29:14.320Z
isFinalized: true
groups: 100
rules: [bounded-live-state, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, import-as-namespace-is-all-or-nothing, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures]
reviewId: 47f9b851
---

_4 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 47f9b851-1 - ignored:pre-existing - no-casts - packages/sdk/app-framework/src/core/capability.ts:299
- 47f9b851-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/core/capability.ts:587
- 47f9b851-3 - ignored:pre-existing - effect-requirement-type-not-erased - packages/sdk/app-framework/src/core/capability.ts:805
- 47f9b851-4 - ignored:other - import-as-namespace-is-all-or-nothing - packages/sdk/app-framework/src/core/index.ts:1
- 47f9b851-5 - ignored:pre-existing - no-casts - packages/sdk/app-framework/src/core/plugin-manager/plugin-manager.test.ts:56
- 47f9b851-6 - ignored:pre-existing - per-test-mutable-fixtures - packages/sdk/app-framework/src/core/plugin-manager/plugin-manager.test.ts:94
- 47f9b851-7 - ignored:pre-existing - no-sleep-in-test - packages/sdk/app-framework/src/core/plugin-manager/plugin-manager.test.ts:1006
- 47f9b851-8 - ignored:pre-existing - effect-requirement-type-not-erased - packages/sdk/app-framework/src/core/plugin.ts:537
- 47f9b851-9 - ignored:pre-existing - no-casts - packages/sdk/app-framework/src/core/plugin.ts:619
- 47f9b851-10 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/core/plugin.ts:857
- 47f9b851-11 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/app-framework/src/core/url-loader.ts:76
- 47f9b851-12 - ignored:pre-existing - bounded-live-state - packages/sdk/app-framework/src/core/url-loader.ts:95
- 47f9b851-13 - ignored:pre-existing - error-messages-carry-context - packages/sdk/app-framework/src/core/url-loader.ts:203
- 47f9b851-14 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/core/url-loader.ts:342

## Issues

# ERROR 47f9b851-1 no-casts `packages/sdk/app-framework/src/core/capability.ts:299`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 299-317 (`const buildTag = <T, S extends string, A extends Arity>(identifier: S, arity:...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-2 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/core/capability.ts:587`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 587-608 (`export const lazyModule = <`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-3 effect-requirement-type-not-erased `packages/sdk/app-framework/src/core/capability.ts:805`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.86. The likeliest place is lines 805-815 (`export const makeModule = <`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-4 import-as-namespace-is-all-or-nothing `packages/sdk/app-framework/src/core/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-15 (`export * as ActivationEvent from './activation-event.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 47f9b851-5 no-casts `packages/sdk/app-framework/src/core/plugin-manager/plugin-manager.test.ts:56`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 56-79 (`const atomCounter = (registry: Registry.AtomRegistry, atom: Atom.Atom<any>) => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-6 per-test-mutable-fixtures `packages/sdk/app-framework/src/core/plugin-manager/plugin-manager.test.ts:94`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 94-117 (`describe('PluginManager', () => {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-7 no-sleep-in-test `packages/sdk/app-framework/src/core/plugin-manager/plugin-manager.test.ts:1006`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 1006-1029 (`activatesOn: SlowEvent,`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-8 effect-requirement-type-not-erased `packages/sdk/app-framework/src/core/plugin.ts:537`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.80. The likeliest place is lines 537-560 (`const resolveModule = (`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 47f9b851-9 no-casts `packages/sdk/app-framework/src/core/plugin.ts:619`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 619-647 (`type LazyPayload = { loader: LazyLoader<any>; options: unknown };`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-10 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/core/plugin.ts:857`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 857-870 (`}`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-11 no-try-catch-in-effect-code `packages/sdk/app-framework/src/core/url-loader.ts:76`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 76-87 (`const getPersistedRemotePlugins = (storage: Storage, key: string): RemotePlug...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 47f9b851-12 bounded-live-state `packages/sdk/app-framework/src/core/url-loader.ts:95`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 95-104 (`const persistRemotePlugin = (storage: Storage, key: string, entry: RemotePlug...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-13 error-messages-carry-context `packages/sdk/app-framework/src/core/url-loader.ts:203`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.82. The likeliest place is lines 203-215 (`if (typeof exported === 'object' && exported !== null && 'make' in exported &...`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 47f9b851-14 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/core/url-loader.ts:342`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 342-353 (`export const preload = (options: PreloadOptions = {}): Effect.Effect<Plugin.P...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### 47f9b851-4

Every entry in `core/index.ts` re-exports a lowercase, hyphenated module under a capital-case namespace
(`export * as Plugin from './plugin.ts'`, `export * as PluginManager from './plugin-manager/index.ts'`, ...).
The new `ModuleImport` entry follows that established local convention, and consumers import it whole
(`import * as ModuleImport from '@dxos/app-framework/ModuleImport'`). Converting the barrel to `Foo.ts`
filenames with the `@import-as-namespace` directive is a package-wide rename, out of scope here.

### System One pass

- model: jev-latest
- base for context: `98f93bca810d7b4173f036d1ce63ef468f2fa1a5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 14 violations written to fragments, 292 uncertain, 239 clean, 0 unanswered
- left for an agentic reviewer: 85 batch(es)

```text
requests: 375 (172 verdicts re-asked with context the model requested)
estimated input tokens: 5603574
billed input tokens: 5305700 (cost $0.2228)
measured chars per token: 3.17
```
