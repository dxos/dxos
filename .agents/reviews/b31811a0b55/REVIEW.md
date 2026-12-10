---
branch: dm/sweet-edison-aznjgq
commit: b31811a0b558f5e06ecc27e90d8c2e9b31cd64fa
base: 52a4d2f84ba942995c1de19f798b8f992e6adbcf
mode: fast
createdAt: 2026-12-10T14:36:01.351Z
isFinalized: true
groups: 160
rules: [confirm-in-dialog-notify-in-toast, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, no-try-catch-in-effect-code, options-object-with-defaults]
reviewId: b31811a0b55
---

_1 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b31811a0b55-1 - resolved - no-try-catch-in-effect-code - packages/core/compute/assistant-evals/src/evals/inbox-pipeline.eval.ts:90
- b31811a0b55-2 - ignored:other - no-casts - packages/plugins/plugin-debug/src/containers/index.ts:38
- b31811a0b55-3 - resolved - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-debug/src/containers/ObjectPanels/SampleMailPanel.tsx:25
- b31811a0b55-4 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-debug/src/operations/add-sample-mail.ts:28
- b31811a0b55-5 - ignored:pre-existing - options-object-with-defaults - packages/plugins/plugin-debug/src/types/DebugOperation.ts:188
- b31811a0b55-6 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19

## Issues

# WARN b31811a0b55-1 no-try-catch-in-effect-code `packages/core/compute/assistant-evals/src/evals/inbox-pipeline.eval.ts:90`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 90-101 (`const programs = Scorer.invocations.pipe(`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b31811a0b55-2 no-casts `packages/plugins/plugin-debug/src/containers/index.ts:38`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 38-41 (`export const StatsPanel: ComponentType<any> = lazy(() =>`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN b31811a0b55-3 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-debug/src/containers/ObjectPanels/SampleMailPanel.tsx:25`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.98. The likeliest place is lines 25-36 (`export const SampleMailPanel = ({ object }: SampleMailPanelProps) => {`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN b31811a0b55-4 namespace-brand-key-prefixing `packages/plugins/plugin-debug/src/operations/add-sample-mail.ts:28`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 28-38 (`{ index, resolve: (db) => SystemTags.findOrCreateSystemTag(db, 'inbox') },`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN b31811a0b55-5 options-object-with-defaults `packages/plugins/plugin-debug/src/types/DebugOperation.ts:188`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.81. The likeliest place is lines 188-201 (`export const Undo = Operation.make({`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN b31811a0b55-6 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.93. The likeliest place is lines 19-22 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `52a4d2f84ba942995c1de19f798b8f992e6adbcf`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 380 uncertain, 445 clean, 0 unanswered
- left for an agentic reviewer: 91 batch(es)

```text
requests: 537 (207 verdicts re-asked with context the model requested)
estimated input tokens: 4396710
billed input tokens: 4285438 (cost $0.1800)
measured chars per token: 3.08
```

### Dismissals

- b31811a0b55-2: not a cast. Every lazy panel in `containers/index.ts` is typed `ComponentType<any>` because `Surface.makeFilter` does not narrow `object`, so a `ComponentType<SampleMailPanelProps>` fails to assign in `react-surface.ts` (TS2322, checked); fixing it means a narrowing filter in app-framework, outside this PR.
- b31811a0b55-4: `'inbox'` is the system tag key the sample spaces already seed with, not a brand or annotation key.
- b31811a0b55-5: line 188 is `Undo`, which this PR does not touch.
- b31811a0b55-6: line 19 (`FunctionRef`) is unchanged by this PR.

