---
branch: dm/sweet-edison-aznjgq
commit: 4a3fa6ef265deab7d90d5ca6802149d440bf3de2
base: 52a4d2f84ba942995c1de19f798b8f992e6adbcf
mode: fast
createdAt: 2026-12-10T15:15:08.692Z
isFinalized: true
groups: 171
rules: [namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, no-try-catch-in-effect-code, options-object-with-defaults, ref-collections-via-query]
reviewId: 4a3fa6ef265
---

_1 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4a3fa6ef265-1 - resolved - no-try-catch-in-effect-code - packages/core/compute/assistant-evals/src/evals/inbox-pipeline.eval.ts:134
- 4a3fa6ef265-2 - ignored:other - no-casts - packages/plugins/plugin-debug/src/containers/index.ts:38
- 4a3fa6ef265-3 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-debug/src/operations/add-sample-mail.ts:29
- 4a3fa6ef265-4 - ignored:pre-existing - options-object-with-defaults - packages/plugins/plugin-debug/src/types/DebugOperation.ts:188
- 4a3fa6ef265-5 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:50
- 4a3fa6ef265-6 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19

## Issues

# WARN 4a3fa6ef265-1 no-try-catch-in-effect-code `packages/core/compute/assistant-evals/src/evals/inbox-pipeline.eval.ts:134`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 134-142 (`const parseInput = (input: string): unknown => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 4a3fa6ef265-2 no-casts `packages/plugins/plugin-debug/src/containers/index.ts:38`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 38-41 (`export const StatsPanel: ComponentType<any> = lazy(() =>`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a3fa6ef265-3 namespace-brand-key-prefixing `packages/plugins/plugin-debug/src/operations/add-sample-mail.ts:29`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.89. The likeliest place is lines 29-40 (`const messages = generateMail({ seeds: MAIL_DATASETS[dataset](), count, now: ...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a3fa6ef265-4 options-object-with-defaults `packages/plugins/plugin-debug/src/types/DebugOperation.ts:188`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.82. The likeliest place is lines 188-201 (`export const Undo = Operation.make({`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a3fa6ef265-5 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:50`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.82. The likeliest place is lines 50-61 (`export const RoutineArticle = ({ role, attendableId, subject }: RoutineArticl...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a3fa6ef265-6 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.91. The likeliest place is lines 19-22 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `52a4d2f84ba942995c1de19f798b8f992e6adbcf`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 216 uncertain, 661 clean, 0 unanswered
- left for an agentic reviewer: 94 batch(es)

```text
requests: 428 (112 verdicts re-asked with context the model requested)
estimated input tokens: 3760178
billed input tokens: 3627572 (cost $0.1524)
measured chars per token: 3.11
```

### Dismissals

- 4a3fa6ef265-2: not a cast. Every lazy panel in `containers/index.ts` is typed `ComponentType<any>` because `Surface.makeFilter` does not narrow `object`, so a `ComponentType<SampleMailPanelProps>` fails to assign in `react-surface.ts` (TS2322, checked); fixing it means a narrowing filter in app-framework, outside this PR.
- 4a3fa6ef265-3: `'inbox'` is the system tag key the sample spaces already seed with, not a brand or annotation key.
- 4a3fa6ef265-4: line 188 is `Undo`, which this PR does not touch.
- 4a3fa6ef265-5: the PR changes only the tab selection in `RoutineArticle`; the trigger reads it points at are unchanged.
- 4a3fa6ef265-6: line 19 (`FunctionRef`) is unchanged by this PR.
