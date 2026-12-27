---
branch: dm/sweet-edison-aznjgq
commit: f9743fe9494f2fdb936edfc1ffaa16b7317292b4
base: 6aff9cec4caaa0be2c7fd8b897989fd4a9792dab
mode: fast
createdAt: 2026-12-10T19:33:02.097Z
isFinalized: true
groups: 233
rules: [code-not-in-strings, containers-share-core-hooks, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, extract-non-rendering-logic-from-component, flat-layer-composition, no-bare-ref-schema-alias, no-casts, no-styling-wrapper-divs, per-test-mutable-fixtures, ref-collections-via-query, structured-logging-not-console, test-asserts-real-behavior]
reviewId: f9743fe9
---

_1 error(s), 41 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- f9743fe9-1 - ignored:false-positive - flat-layer-composition - packages/core/compute/pipeline-email/src/stages/InboxStage.model.test.ts:94
- f9743fe9-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline/src/Source.ts:143
- f9743fe9-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:185
- f9743fe9-4 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:197
- f9743fe9-5 - ignored:false-positive - test-asserts-real-behavior - packages/plugins/plugin-inbox/src/skills/resources/resources.test.ts:21
- f9743fe9-6 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122
- f9743fe9-7 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/util/wire.ts:34
- f9743fe9-8 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-script/src/routine-templates/templates.test.ts:139
- f9743fe9-9 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/routine-templates/templates.test.ts:172
- f9743fe9-10 - ignored:false-positive - code-not-in-strings - packages/plugins/plugin-script/src/routine-templates/templates.test.ts:427
- f9743fe9-11 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:158
- f9743fe9-12 - ignored:false-positive - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:253
- f9743fe9-13 - ignored:false-positive - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:730
- f9743fe9-14 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:23
- f9743fe9-15 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:70
- f9743fe9-16 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:26
- f9743fe9-17 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:62
- f9743fe9-18 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/draft-replies.script.ts:84
- f9743fe9-19 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/draft-replies.script.ts:96
- f9743fe9-20 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:67
- f9743fe9-21 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:91
- f9743fe9-22 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/inbox-assistant.script.ts:138
- f9743fe9-23 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/inbox-assistant.script.ts:150
- f9743fe9-24 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/inbox-contacts.script.ts:58
- f9743fe9-25 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/inbox-contacts.script.ts:82
- f9743fe9-26 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/inbox-digest.script.ts:39
- f9743fe9-27 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/inbox-digest.script.ts:99
- f9743fe9-28 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/organization-research.script.ts:72
- f9743fe9-29 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/organization-research.script.ts:96
- f9743fe9-30 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/sales-funnel.script.ts:72
- f9743fe9-31 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/sales-funnel.script.ts:96
- f9743fe9-32 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/sender-counts.script.ts:85
- f9743fe9-33 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/sender-counts.script.ts:97
- f9743fe9-34 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/summarize-messages.script.ts:72
- f9743fe9-35 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/summarize-messages.script.ts:96
- f9743fe9-36 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/support-inbox.script.ts:59
- f9743fe9-37 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19
- f9743fe9-38 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:109
- f9743fe9-39 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:157
- f9743fe9-40 - ignored:pre-existing - empty-container-uses-empty - packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:241
- f9743fe9-41 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:366
- f9743fe9-42 - ignored:false-positive - no-casts - packages/ui/react-ui-trace/src/execution-graph/execution-graph.ts:219

## Issues

# WARN f9743fe9-1 flat-layer-composition `packages/core/compute/pipeline-email/src/stages/InboxStage.model.test.ts:94`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 94-110 (`const countedModel = () => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline/src/Source.ts:143`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 143-154 (`export const feed = <F extends Filter.Any, E, R>(`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:185`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 185-196 (`const useTraceDumpHatch: (space: TracePanelProps['space']) => void = import.m...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-4 structured-logging-not-console `packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:197`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.80. The likeliest place is lines 197-208 (`const json = JSON.stringify(data, null, 2);`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-5 test-asserts-real-behavior `packages/plugins/plugin-inbox/src/skills/resources/resources.test.ts:21`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.85. The likeliest place is lines 21-32 (`describe('Inbox recipes', () => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-6 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.81. The likeliest place is lines 122-133 (`wireTriggers(subject);`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-7 ref-collections-via-query `packages/plugins/plugin-routine/src/util/wire.ts:34`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.88. The likeliest place is lines 34-45 (`export const wireTriggers = (routine: Routine.Routine): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-8 flat-layer-composition `packages/plugins/plugin-script/src/routine-templates/templates.test.ts:139`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 139-150 (`const inSpace = (ctx: TestContext, body: (calls: { count: number }) => Effect...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-9 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/routine-templates/templates.test.ts:172`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 172-179 (`const create = (template: typeof Templates.senderCounts, input: Record<string...`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-10 code-not-in-strings `packages/plugins/plugin-script/src/routine-templates/templates.test.ts:427`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.85. The likeliest place is lines 427-439 (`const FAILS_ON_SECOND_PAGE = INBOX_CONTACTS.replace('const PAGE = 20;', 'cons...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-11 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:158`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 158-181 (`const runnerLayer = (modules: Readonly<Record<string, ModuleRunner.ModuleLoad...`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-12 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:253`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.94. The likeliest place is lines 253-270 (`const COUNT = ``, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-13 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:730`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.88. The likeliest place is lines 730-753 (`);`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-14 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:23`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 23-33 (`const CountCompanies = Operation.make({`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-15 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:70`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 70-83 (`Record.fromEntries,`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:26`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.91. The likeliest place is lines 26-37 (`const CountEmails = Operation.make({`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-17 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:62`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.93. The likeliest place is lines 62-75 (`Record.fromEntries,`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-18 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/draft-replies.script.ts:84`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 84-95 (`}`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-19 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/draft-replies.script.ts:96`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 96-108 (`if (position) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-20 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:67`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 67-78 (`sink: (page) =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-21 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:91`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 91-102 (`if (position) {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-22 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/inbox-assistant.script.ts:138`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 138-149 (`if (position) {`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-23 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/inbox-assistant.script.ts:150`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 150-161 (`}),`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-24 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/inbox-contacts.script.ts:58`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 58-69 (`yield* Stream.fromIterable(messages).pipe(`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-25 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/inbox-contacts.script.ts:82`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.94. The likeliest place is lines 82-93 (`if (position) {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-26 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/inbox-digest.script.ts:39`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 39-50 (`export default InboxDigest.pipe(`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-27 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/inbox-digest.script.ts:99`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 99-113 (`),`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-28 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/organization-research.script.ts:72`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 72-83 (`Pipeline.run({`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-29 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/organization-research.script.ts:96`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.93. The likeliest place is lines 96-103 (`}`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-30 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/sales-funnel.script.ts:72`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 72-83 (`Effect.gen(function* () {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-31 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/sales-funnel.script.ts:96`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.93. The likeliest place is lines 96-100 (`return { read: messages.length };`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-32 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/sender-counts.script.ts:85`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 85-96 (`Effect.gen(function* () {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-33 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/sender-counts.script.ts:97`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.93. The likeliest place is lines 97-108 (`}`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-34 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/summarize-messages.script.ts:72`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 72-83 (`Pipeline.run({`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-35 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/summarize-messages.script.ts:96`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.93. The likeliest place is lines 96-103 (`}`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-36 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/support-inbox.script.ts:59`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 59-70 (`sink: (page) =>`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-37 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.91. The likeliest place is lines 19-26 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-38 extract-non-rendering-logic-from-component `packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:109`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 109-120 (`if (branchesProp) {`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-39 containers-share-core-hooks `packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:157`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.94. The likeliest place is lines 157-168 (`useEffect(() => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-40 empty-container-uses-empty `packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:241`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.90. The likeliest place is lines 241-252 (`);`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN f9743fe9-41 no-styling-wrapper-divs `packages/ui/react-ui-trace/src/components/Timeline/Timeline.tsx:366`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.90. The likeliest place is lines 366-379 (`ref={windowRef}`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# ERROR f9743fe9-42 no-casts `packages/ui/react-ui-trace/src/execution-graph/execution-graph.ts:219`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 219-242 (`const parseAgentRequestEnd = (data: unknown): AgentRequestEndData | undefined...`, location confidence 0.13). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `6aff9cec4caaa0be2c7fd8b897989fd4a9792dab`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 42 violations written to fragments, 332 uncertain, 1512 clean, 0 unanswered
- left for an agentic reviewer: 100 batch(es)

```text
requests: 784 (201 verdicts re-asked with context the model requested)
estimated input tokens: 7240629
billed input tokens: 6767126 (cost $0.2842)
measured chars per token: 3.21
```
