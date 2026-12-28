---
branch: dm/thread-no-side-color
commit: 4e41b32ef90a68e5c8e875f6ab7cdfca98a8b8e0
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-27T23:11:15.433Z
isFinalized: true
groups: 109
rules: [design-tokens-not-raw-spacing-sizing, namespace-brand-key-prefixing, no-casts, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code]
reviewId: 4e41b32ef90
---

_1 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4e41b32ef90-1 - ignored:pre-existing - no-casts - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:95
- 4e41b32ef90-2 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:191
- 4e41b32ef90-3 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:238
- 4e41b32ef90-4 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:133
- 4e41b32ef90-5 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433
- 4e41b32ef90-6 - ignored:pre-existing - no-trivial-wrappers-over-official-apis - packages/ui/react-ui-assistant/src/testing/hierarchical-feed.ts:30
- 4e41b32ef90-7 - ignored:pre-existing - namespace-brand-key-prefixing - packages/ui/react-ui-assistant/src/types.ts:108
- 4e41b32ef90-8 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:213

## Issues

# ERROR 4e41b32ef90-1 no-casts `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:95`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 95-118 (`model.patch(reply.id, { ...reply, blocks } as Message.Message);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-2 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:191`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 191-214 (`const PromptInput = ({`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-3 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:238`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.91. The likeliest place is lines 238-264 (`[model, count],`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-4 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:133`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 133-144 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-5 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 433-444 (`</div>`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-6 no-trivial-wrappers-over-official-apis `packages/ui/react-ui-assistant/src/testing/hierarchical-feed.ts:30`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.80. The likeliest place is lines 30-37 (`const prompt = (text: string) =>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-7 namespace-brand-key-prefixing `packages/ui/react-ui-assistant/src/types.ts:108`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.83. The likeliest place is lines 108-117 (`export const DeliveryAnnotation: Annotation.Annotation<DeliveryStatus> = Anno...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e41b32ef90-8 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:213`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 213-223 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 132 uncertain, 109 clean, 0 unanswered
- left for an agentic reviewer: 74 batch(es)

```text
requests: 140 (75 verdicts re-asked with context the model requested)
estimated input tokens: 1421822
billed input tokens: 1411132 (cost $0.0593)
measured chars per token: 3.02
```
