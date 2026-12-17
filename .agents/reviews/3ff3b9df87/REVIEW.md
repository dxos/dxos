---
branch: worktree-welcome-account-bind
commit: 3ff3b9df872f7b2e741c9e504d575582e098c389
base: 97e4a7ddbc3dc7c8c1f1e2b90ed233db288df238
mode: fast
createdAt: 2026-12-16T19:26:08.189Z
isFinalized: true
groups: 95
rules: [business-logic-out-of-ui, error-messages-carry-context, keep-parallel-apis-structurally-aligned, no-silent-storage-fallback, no-sleep-in-test, no-try-catch-in-effect-code, one-operation-per-navigation-intent, retries-via-schedule-with-evidence]
reviewId: 3ff3b9df87
---

_1 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 3ff3b9df87-1 - ignored:false-positive - business-logic-out-of-ui - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:75
- 3ff3b9df87-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:279
- 3ff3b9df87-3 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/plugins/plugin-onboarding/src/credentials/util.ts:44
- 3ff3b9df87-4 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-onboarding/src/onboarding-manager.test.ts:203
- 3ff3b9df87-5 - resolved - retries-via-schedule-with-evidence - packages/plugins/plugin-onboarding/src/onboarding-manager.ts:328
- 3ff3b9df87-6 - ignored:pre-existing - one-operation-per-navigation-intent - packages/plugins/plugin-onboarding/src/onboarding-manager.ts:400
- 3ff3b9df87-7 - ignored:intentional - no-silent-storage-fallback - packages/plugins/plugin-onboarding/src/pending-account-bind.test.ts:87
- 3ff3b9df87-8 - resolved - error-messages-carry-context - packages/plugins/plugin-onboarding/src/pending-account-bind.ts:88

## Issues

# WARN 3ff3b9df87-1 business-logic-out-of-ui `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:75`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.90. The likeliest place is lines 75-86 (`pendingRef.current = true;`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ff3b9df87-2 no-try-catch-in-effect-code `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:279`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 279-290 (`} catch (err) {`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ff3b9df87-3 keep-parallel-apis-structurally-aligned `packages/plugins/plugin-onboarding/src/credentials/util.ts:44`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.81. The likeliest place is lines 44-55 (`export const bindTestAccount = async ({`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ff3b9df87-4 no-sleep-in-test `packages/plugins/plugin-onboarding/src/onboarding-manager.test.ts:203`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 203-214 (`const storage = createMemoryStorage();`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ff3b9df87-5 retries-via-schedule-with-evidence `packages/plugins/plugin-onboarding/src/onboarding-manager.ts:328`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.88. The likeliest place is lines 328-339 (`private async _retryPendingAccountBind(): Promise<void> {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ff3b9df87-6 one-operation-per-navigation-intent `packages/plugins/plugin-onboarding/src/onboarding-manager.ts:400`

System One judges this a likely violation of `one-operation-per-navigation-intent` (One operation call carries a navigation intent; don't chain operations that race), p=0.90. The likeliest place is lines 400-411 (`actionLabel: ['passkey-setup-toast-action.label', { ns: OnboardingNamespace.k...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 3ff3b9df87-7 no-silent-storage-fallback `packages/plugins/plugin-onboarding/src/pending-account-bind.test.ts:87`

System One judges this a likely violation of `no-silent-storage-fallback` (Never fall back silently to memory storage when persistent storage fails), p=0.82. The likeliest place is lines 87-101 (`},`, location confidence 0.48). Judged with added `test` context after a first pass of 0.36. This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ff3b9df87-8 error-messages-carry-context `packages/plugins/plugin-onboarding/src/pending-account-bind.ts:88`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 88-99 (`#write(entry: StoredEntry): void {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Triage

- 3ff3b9df87-1: false positive. The PR moves the test-email bind out of the container into `OnboardingManager` (`holdAccountBind`/`completeAccountBind`); the container only invokes the shared `HubHttpClient.login` and the manager capability, with no fetch or mapping code of its own.
- 3ff3b9df87-2: pre-existing. The flagged `try`/`catch` in `handleJoinWaitlist` (and the one around the login submit) predate this PR.
- 3ff3b9df87-3: false positive. `joinWaitlist` and `bindTestAccount` are different hub operations (waitlist request vs. account bind), not equivalent APIs of parallel modules.
- 3ff3b9df87-4: pre-existing. The `setTimeout(100)` waits are in invitation tests this PR did not touch; the PR's new retry test uses fake timers.
- 3ff3b9df87-5: resolved. The hand-rolled sleep-and-backoff loop in `_retryPendingAccountBind` is now `Effect.retry` with `Schedule.exponential('5 seconds', 2)` and `times: 5`, interrupted by the manager context's signal. The evidence that a retry succeeds is the hub's per-IP login rate limit (`{}` answer) and the test "keeps retrying a pending sign-up the hub does not admit".
- 3ff3b9df87-6: pre-existing. The `SwitchWorkspace` + `Open` chain in the passkey toast's `onAction` predates this PR.
- 3ff3b9df87-7: intentional. The rule targets a persistent data backend (OPFS/SQLite/IndexedDB) swapped for memory, which hides the user's data. `PendingAccountBind` is a small cross-reload hint, not a data backend: where `localStorage` refuses the write, the page that started the sign-up still holds the bind in memory so it is sent, and failing instead would strand the new identity unbound. The fallback is not silent: it logs a warning with the storage key and the original error.
- 3ff3b9df87-8: resolved. `#write` no longer throws a context-free `new Error('no storage')` to reach its own catch; a missing storage takes an explicit branch, and both fallback warnings carry the storage key.

### System One pass

- model: jev-latest
- base for context: `97e4a7ddbc3dc7c8c1f1e2b90ed233db288df238`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 162 uncertain, 124 clean, 0 unanswered
- left for an agentic reviewer: 73 batch(es)

```text
requests: 168 (116 verdicts re-asked with context the model requested)
estimated input tokens: 1719974
billed input tokens: 1660191 (cost $0.0697)
measured chars per token: 3.11
```
