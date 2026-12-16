---
branch: claude/meetings-agent-tile
commit: ba2d2378ea1e96e9f6e4765b9284152d9f1e09c5
base: 1ea54b1d747b62896f595c2acb902570a062228e
mode: fast
createdAt: 2026-12-14T19:12:24.885Z
isFinalized: true
groups: 71
rules: [extract-non-rendering-logic-from-component]
reviewId: ba2d2378ea
---

_0 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- ba2d2378ea-1 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Participant/AgentAvatar.tsx:34
- ba2d2378ea-2 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Participant/ParticipantGrid.tsx:48

## Issues

# WARN ba2d2378ea-1 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Participant/AgentAvatar.tsx:34`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.94. The likeliest place is lines 34-45 (`const destination = context.createMediaStreamDestination();`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN ba2d2378ea-2 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Participant/ParticipantGrid.tsx:48`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.81. The likeliest place is lines 48-59 (`};`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1ea54b1d747b62896f595c2acb902570a062228e`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 2 violations written to fragments, 48 uncertain, 74 clean, 0 unanswered
- left for an agentic reviewer: 40 batch(es)

```text
requests: 72 (25 verdicts re-asked with context the model requested)
estimated input tokens: 264453
billed input tokens: 246498 (cost $0.0104)
measured chars per token: 3.22
```
