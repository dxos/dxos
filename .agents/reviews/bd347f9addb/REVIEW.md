---
branch: worktree-gemini-tool-signature
commit: bd347f9addb6cf926965de22edbc3a46bcc97ac7
base: a457f120abf7f4140c25bfd646199980a576669f
mode: fast
createdAt: 2026-12-24T12:19:33.123Z
isFinalized: true
groups: 162
rules: [attribute-every-decision, design-tokens-not-raw-spacing-sizing, event-handler-naming-convention, extract-non-rendering-logic-from-component, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, reactive-state-via-atom-bridge, story-for-new-ui-component]
reviewId: bd347f9addb
---

_0 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- bd347f9addb-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:861
- bd347f9addb-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:56
- bd347f9addb-3 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:93
- bd347f9addb-4 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:984
- bd347f9addb-5 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1112
- bd347f9addb-6 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:159
- bd347f9addb-7 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433
- bd347f9addb-8 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433
- bd347f9addb-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:205
- bd347f9addb-10 - ignored:false-positive - story-for-new-ui-component - packages/ui/react-ui-assistant/src/widgets/ErrorWidget.tsx:19

## Issues

# WARN bd347f9addb-1 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:861`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 861-877 (````mdl`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-2 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:56`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 56-61 (`const makeGate = Effect.gen(function* () {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-3 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:93`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 93-109 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-4 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:984`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 984-1015 (`const ChatContextDrawer = () => {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-5 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1112`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 1112-1129 (`const ChatTaskQuestions = ({ tasks }: { tasks: readonly Task.Task[] }) => {`, location confidence 0.15). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-6 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:159`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.83. The likeliest place is lines 159-170 (`const handleRewind = useCallback((id: string) => onEvent?.({ type: 'rewind', ...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-7 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 433-444 (`<div className={mx('relative min-w-0 flex flex-col items-end', showTokens && ...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-8 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 433-444 (`<div className={mx('relative min-w-0 flex flex-col items-end', showTokens && ...`, location confidence 0.48). Judged with added `imports, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-9 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:205`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 205-215 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN bd347f9addb-10 story-for-new-ui-component `packages/ui/react-ui-assistant/src/widgets/ErrorWidget.tsx:19`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 19-30 (`export const ErrorWidget = ({ children }: WidgetProps) => {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a457f120abf7f4140c25bfd646199980a576669f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 446 uncertain, 394 clean, 0 unanswered
- left for an agentic reviewer: 109 batch(es)

```text
requests: 527 (280 verdicts re-asked with context the model requested)
estimated input tokens: 5008835
billed input tokens: 4918666 (cost $0.2066)
measured chars per token: 3.05
```
