---
branch: claude/upbeat-germain-e3a04e
commit: 1ed7595f828e81e2cce4266a231892a390d1f607
base: 61f9af5b56f76af9ef5169183606890eb5aa57e0
mode: fast
createdAt: 2026-12-10T19:14:54.381Z
isFinalized: true
groups: 136
rules: [atom-lifetime-bound-to-owner, deferred-callback-owns-its-context, errors-extend-base-error, import-as-namespace-is-all-or-nothing, no-try-catch-in-effect-code, reactive-state-via-atom-bridge]
reviewId: 1ed7595f82
---

_1 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 1ed7595f82-1 - resolved - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/call-manager.ts:101
- 1ed7595f82-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-manager.ts:413
- 1ed7595f82-3 - ignored:pre-existing - deferred-callback-owns-its-context - packages/plugins/plugin-calls/src/calls/call-manager.ts:473
- 1ed7595f82-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-simulation.ts:116
- 1ed7595f82-5 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/media-service.ts:77
- 1ed7595f82-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/media-service.ts:137
- 1ed7595f82-7 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:13
- 1ed7595f82-8 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:31
- 1ed7595f82-9 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/types/CallsService.ts:1
- 1ed7595f82-10 - ignored:false-positive - errors-extend-base-error - packages/plugins/plugin-calls/src/types/CallsService.ts:22

## Issues

# WARN 1ed7595f82-1 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/call-manager.ts:101`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.88. The likeliest place is lines 101-112 (`readonly #seed = Atom.make<GlobalState | undefined>(undefined).pipe(Atom.keep...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-2 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-manager.ts:413`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 413-424 (`if (generation === this.#joinGeneration) {`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-3 deferred-callback-owns-its-context `packages/plugins/plugin-calls/src/calls/call-manager.ts:473`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.80. The likeliest place is lines 473-484 (`}`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-4 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-simulation.ts:116`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 116-127 (`}`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-5 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/media-service.ts:77`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.95. The likeliest place is lines 77-88 (`export class MediaServiceImpl extends Resource implements MediaService.Service {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-6 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/media-service.ts:137`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 137-148 (`meeting = await this._options.session.join(ticket.authToken);`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-7 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:13`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.83. The likeliest place is lines 13-24 (`import * as UiHooks from '@dxos/react-ui/Hooks';`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-8 reactive-state-via-atom-bridge `packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:31`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.89. The likeliest place is lines 31-42 (`const useCallStats = (manager: Pick<CallManager, 'getStats'> | undefined): Me...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1ed7595f82-9 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/types/CallsService.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-21 (`import * as Schema from 'effect/Schema';`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 1ed7595f82-10 errors-extend-base-error `packages/plugins/plugin-calls/src/types/CallsService.ts:22`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.86. The likeliest place is lines 22-37 (`export class NotSupportedError extends BaseError.extend(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `61f9af5b56f76af9ef5169183606890eb5aa57e0`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 416 uncertain, 325 clean, 0 unanswered
- left for an agentic reviewer: 81 batch(es)

```text
requests: 432 (292 verdicts re-asked with context the model requested)
estimated input tokens: 3555367
billed input tokens: 3475767 (cost $0.1460)
measured chars per token: 3.07
```

### Triage

- 1ed7595f82-1: fixed; `CallManager`'s own atoms are owned by it through `AtomEx.makeOwned` instead of pinned with `keepAlive`.
- 1ed7595f82-2, -4, -6: the `try`/`catch` blocks predate this PR, in promise-based code; the PR changed one line inside two of the catches.
- 1ed7595f82-3, -7, -8, -9: code this PR does not touch.
- 1ed7595f82-5: `MediaServiceImpl`'s `keepAlive` atoms predate this PR (milestone 1); this PR only reworded their comment.
- 1ed7595f82-10: `NotSupportedError` already extends `BaseError.extend`.
