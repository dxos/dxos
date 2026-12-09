---
branch: claude/pipeline-skill-load-refs
commit: 227ad3e8ebd5735c01db3b4657a9e73a11ccdf92
base: 39790f7ef2ce143ef708339ccca10122321d8c32
mode: fast
createdAt: 2026-12-08T22:50:21.510Z
isFinalized: true
groups: 57
rules: [effect-fn-not-hand-wrapped-gen, import-as-namespace-is-all-or-nothing, namespace-brand-key-prefixing, structured-logging-not-console]
reviewId: 227ad3e8eb
---

_0 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 227ad3e8eb-1 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- 227ad3e8eb-2 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- 227ad3e8eb-3 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- 227ad3e8eb-4 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-script/src/skills/PipelineSkill.ts:1

## Issues

# WARN 227ad3e8eb-1 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 227ad3e8eb-2 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 40-51 (`const tasks = yield* Effect.forEach(followUps.tasks, (ref) => Effect.promise(...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 227ad3e8eb-3 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 52-63 (`Pipeline.run({`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 227ad3e8eb-4 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-script/src/skills/PipelineSkill.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import * as Skill from '@dxos/compute/Skill';`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `39790f7ef2ce143ef708339ccca10122321d8c32`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 4 violations written to fragments, 36 uncertain, 46 clean, 0 unanswered
- left for an agentic reviewer: 37 batch(es)

```text
requests: 52 (20 verdicts re-asked with context the model requested)
estimated input tokens: 230744
billed input tokens: 203479 (cost $0.0085)
measured chars per token: 3.40
```
