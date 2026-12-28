---
branch: HEAD
commit: d1334af407b8db505c6250d0764498af188c4e35
base: 6e21458b
mode: fast
createdAt: 2026-12-28T01:55:27.416Z
isFinalized: true
groups: 98
rules: [atom-lifetime-bound-to-owner, effect-fn-not-hand-wrapped-gen, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code, reactive-state-via-atom-bridge]
reviewId: d1334af4
---

_0 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d1334af4-1 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.test.ts:137
- d1334af4-2 - ignored:intentional - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:213
- d1334af4-3 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:213
- d1334af4-4 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:717
- d1334af4-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/session/AiContext.ts:921
- d1334af4-6 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-assistant/src/hooks/useMcpConnections.ts:35

## Issues

# WARN d1334af4-1 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.test.ts:137`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.81. The likeliest place is lines 137-160 (`const opening = binder.open().then(`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN d1334af4-2 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN d1334af4-3 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN d1334af4-4 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:717`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 717-740 (`} catch (error) {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN d1334af4-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/session/AiContext.ts:921`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 921-936 (`type CurrentSessionServices = Process.ManagerService | Database.Service;`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN d1334af4-6 reactive-state-via-atom-bridge `packages/plugins/plugin-assistant/src/hooks/useMcpConnections.ts:35`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.88. The likeliest place is lines 35-44 (`const useBuiltinMcpServers = (db: Database.Database | undefined): Connection....`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `6e21458b`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 148 uncertain, 92 clean, 0 unanswered
- left for an agentic reviewer: 80 batch(es)

```text
requests: 140 (94 verdicts re-asked with context the model requested)
estimated input tokens: 1737256
billed input tokens: 1630188 (cost $0.0685)
measured chars per token: 3.20
```
