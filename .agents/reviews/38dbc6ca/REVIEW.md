---
branch: HEAD
commit: 38dbc6ca2f11fbf387ed0de6d508b11d534d1343
base: 20c63ae74cb176b6ad2aa7b54030145bf60a976e
mode: fast
createdAt: 2026-12-28T21:11:28.570Z
isFinalized: true
groups: 81
rules: [declare-optional-services-with-noop-layers, error-messages-carry-context, event-handler-naming-convention, log-fire-and-forget-rejections, minimal-precise-tests, no-casts, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-try-catch-in-effect-code, retries-via-schedule-with-evidence]
reviewId: 38dbc6ca
---

_3 error(s), 12 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 38dbc6ca-1 - resolved - event-handler-naming-convention - packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:42
- 38dbc6ca-2 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:240
- 38dbc6ca-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:240
- 38dbc6ca-4 - ignored:pre-existing - error-messages-carry-context - packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:240
- 38dbc6ca-5 - ignored:pre-existing - log-fire-and-forget-rejections - packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:288
- 38dbc6ca-6 - ignored:pre-existing - no-retries-or-skips-for-flaky-tests - packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:36
- 38dbc6ca-7 - ignored:pre-existing - no-sleep-in-test - packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:106
- 38dbc6ca-8 - ignored:pre-existing - log-fire-and-forget-rejections - packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:262
- 38dbc6ca-9 - ignored:pre-existing - minimal-precise-tests - packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:262
- 38dbc6ca-10 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:466
- 38dbc6ca-11 - ignored:pre-existing - event-handler-naming-convention - packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:67
- 38dbc6ca-12 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:198
- 38dbc6ca-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:414
- 38dbc6ca-14 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:606
- 38dbc6ca-15 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:682

## Issues

# WARN 38dbc6ca-1 event-handler-naming-convention `packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:42`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.83. The likeliest place is lines 42-53 (`type InvitationHostExtensionCallbacks = {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 38dbc6ca-2 no-casts `packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:240`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.80. The likeliest place is lines 240-251 (`throw new Error('Not authenticated');`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-3 no-try-catch-in-effect-code `packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:240`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 240-251 (`throw new Error('Not authenticated');`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-4 error-messages-carry-context `packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:240`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 240-251 (`throw new Error('Not authenticated');`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-5 log-fire-and-forget-rejections `packages/sdk/client-services/src/internal/invitations/invitation-host-extension.ts:288`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.96. The likeliest place is lines 288-299 (`await cancelWithContext(this._ctx, asyncTimeout(optionsAcknowledged, OPTIONS_...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-6 no-retries-or-skips-for-flaky-tests `packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:36`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.98. The likeliest place is lines 36-45 (`type StateUpdateSink = PushStream<Invitation> & {`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-7 no-sleep-in-test `packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:106`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 106-117 (`await sleep(10);`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-8 log-fire-and-forget-rejections `packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:262`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.82. The likeliest place is lines 262-273 (`condition: () =>`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-9 minimal-precise-tests `packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:262`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.82. The likeliest place is lines 262-273 (`condition: () =>`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 38dbc6ca-10 no-casts `packages/sdk/client-services/src/internal/invitations/invitations-handler.test.ts:466`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 466-477 (`},`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-11 event-handler-naming-convention `packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:67`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 67-85 (`export type InvitationFlowHooks = {`, location confidence 0.40). Judged with added `siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 38dbc6ca-12 no-casts `packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:198`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.81. The likeliest place is lines 198-221 (`return admissionResponse;`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-13 no-try-catch-in-effect-code `packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:414`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 414-437 (`scheduleTask(connectionCtx, async () => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-14 retries-via-schedule-with-evidence `packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:606`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.84. The likeliest place is lines 606-629 (`setState: (newState: Invitation_State) => void,`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 38dbc6ca-15 declare-optional-services-with-noop-layers `packages/sdk/client-services/src/internal/invitations/invitations-handler.ts:682`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.88. The likeliest place is lines 682-693 (`export const InvitationsHandlerLayer = (`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `20c63ae74cb176b6ad2aa7b54030145bf60a976e`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 15 violations written to fragments, 126 uncertain, 103 clean, 0 unanswered
- left for an agentic reviewer: 59 batch(es)

```text
requests: 144 (79 verdicts re-asked with context the model requested)
estimated input tokens: 1588472
billed input tokens: 1516485 (cost $0.0637)
measured chars per token: 3.14
```
