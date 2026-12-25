---
branch: worktree-gemini-tool-signature
commit: b026413372eae7419da5fd413837c63585cfc6c7
base: 11c344311408127f85e3bdc6659e96295d17d3dd
mode: fast
createdAt: 2026-12-24T13:08:23.517Z
isFinalized: true
groups: 168
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, design-tokens-not-raw-spacing-sizing, error-messages-carry-context, errors-extend-base-error, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, namespace-brand-key-prefixing, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, reactive-state-via-atom-bridge, story-for-new-ui-component]
reviewId: b026413372e
---

_1 error(s), 15 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b026413372e-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:861
- b026413372e-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43
- b026413372e-3 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:167
- b026413372e-4 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:371
- b026413372e-5 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:611
- b026413372e-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:875
- b026413372e-7 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:326
- b026413372e-8 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:892
- b026413372e-9 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:940
- b026413372e-10 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1209
- b026413372e-11 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:178
- b026413372e-12 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433
- b026413372e-13 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433
- b026413372e-14 - ignored:pre-existing - namespace-brand-key-prefixing - packages/ui/react-ui-assistant/src/types.ts:108
- b026413372e-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:213
- b026413372e-16 - ignored:false-positive - story-for-new-ui-component - packages/ui/react-ui-assistant/src/widgets/ErrorWidget.tsx:19

## Issues

# WARN b026413372e-1 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:861`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 861-877 (````mdl`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-2 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 43-61 (`const Gate = Operation.make({`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b026413372e-3 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:167`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 167-181 (`export class AiUsageQuotaError extends Error {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-4 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:371`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 371-394 (`public readonly streaming = Atom.make<boolean>((get) => get(this.#streaming)....`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-5 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:611`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 611-634 (`Effect.provide(this._spaceLayer),`, location confidence 0.27). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-6 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:875`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 875-898 (`} catch (err) {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-7 error-messages-carry-context `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:326`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 326-349 (`throw result;`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-8 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:892`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 892-915 (`const ChatPrompt = ({ classNames, ...props }: ChatPromptProps) => {`, location confidence 0.14). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-9 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:940`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 940-963 (`lazyMount={false}`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-10 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1209`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.83. The likeliest place is lines 1209-1231 (`type ChatSuggestionsProps = Util.ThemedClassName<{`, location confidence 0.15). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-11 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:178`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.84. The likeliest place is lines 178-189 (`const [showAuthors, setShowAuthors] = useState(() => hasOtherAuthors(model.me...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-12 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 433-444 (`<div className={mx('relative min-w-0 flex flex-col items-end', showTokens && ...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-13 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:433`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 433-444 (`<div className={mx('relative min-w-0 flex flex-col items-end', showTokens && ...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-14 namespace-brand-key-prefixing `packages/ui/react-ui-assistant/src/types.ts:108`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.80. The likeliest place is lines 108-117 (`export const DeliveryAnnotation: Annotation.Annotation<DeliveryStatus> = Anno...`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-15 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:213`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 213-223 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN b026413372e-16 story-for-new-ui-component `packages/ui/react-ui-assistant/src/widgets/ErrorWidget.tsx:19`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 19-30 (`export const ErrorWidget = ({ children }: WidgetProps) => {`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `11c344311408127f85e3bdc6659e96295d17d3dd`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 16 violations written to fragments, 256 uncertain, 645 clean, 0 unanswered
- left for an agentic reviewer: 108 batch(es)

```text
requests: 420 (141 verdicts re-asked with context the model requested)
estimated input tokens: 4700575
billed input tokens: 4552562 (cost $0.1912)
measured chars per token: 3.10
```
