---
branch: claude/stoic-murdock-e78d59
commit: 16b3e4d0b6389701e784c66ee86da846d3fdb41d
base: e5add47bfbb5193baf4c3d654636167d590dc8ec
mode: fast
createdAt: 2026-12-27T16:12:37.114Z
isFinalized: true
groups: 255
rules: [attribute-every-decision, business-logic-out-of-ui, confirm-in-dialog-notify-in-toast, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, no-casts, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, one-operation-per-navigation-intent, operations-resolve-database-from-service, scope-of-every-op-is-explicit, stable-component-for-optional-content, subscribe-where-you-read, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: 16b3e4d0b63
---

_5 error(s), 33 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 16b3e4d0b63-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:72
- 16b3e4d0b63-2 - ignored:pre-existing - empty-container-uses-empty - packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:84
- 16b3e4d0b63-3 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:84
- 16b3e4d0b63-4 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:108
- 16b3e4d0b63-5 - ignored:pre-existing - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:120
- 16b3e4d0b63-6 - resolved - no-try-catch-in-effect-code - packages/plugins/plugin-client/src/containers/EmailInvitationContainer/EmailInvitationContainer.tsx:45
- 16b3e4d0b63-7 - ignored:intentional - business-logic-out-of-ui - packages/plugins/plugin-client/src/containers/EmailInvitationContainer/EmailInvitationContainer.tsx:45
- 16b3e4d0b63-8 - ignored:intentional - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-client/src/containers/EmailInvitationContainer/EmailInvitationContainer.tsx:141
- 16b3e4d0b63-9 - ignored:intentional - no-casts - packages/plugins/plugin-client/src/containers/index.ts:1
- 16b3e4d0b63-10 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx:35
- 16b3e4d0b63-11 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx:47
- 16b3e4d0b63-12 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx:83
- 16b3e4d0b63-13 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-deck/src/capabilities/url-handler.ts:49
- 16b3e4d0b63-14 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-onboarding/dx.config.ts:91
- 16b3e4d0b63-15 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-onboarding/src/capabilities/navigation-handler.ts:25
- 16b3e4d0b63-16 - ignored:false-positive - event-handler-naming-convention - packages/plugins/plugin-onboarding/src/capabilities/onboarding.ts:45
- 16b3e4d0b63-17 - ignored:pre-existing - no-casts - packages/plugins/plugin-onboarding/src/containers/index.ts:1
- 16b3e4d0b63-18 - ignored:pre-existing - no-casts - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.stories.tsx:31
- 16b3e4d0b63-19 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx:173
- 16b3e4d0b63-20 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx:413
- 16b3e4d0b63-21 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx:933
- 16b3e4d0b63-22 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:75
- 16b3e4d0b63-23 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:75
- 16b3e4d0b63-24 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-onboarding/src/onboarding-manager.test.ts:192
- 16b3e4d0b63-25 - ignored:false-positive - event-handler-naming-convention - packages/plugins/plugin-onboarding/src/onboarding-manager.ts:49
- 16b3e4d0b63-26 - ignored:pre-existing - one-operation-per-navigation-intent - packages/plugins/plugin-onboarding/src/onboarding-manager.ts:440
- 16b3e4d0b63-27 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-onboarding/src/pending-space-invitation.ts:164
- 16b3e4d0b63-28 - resolved - use-context-scoped-cancellation - packages/plugins/plugin-onboarding/src/util.ts:135
- 16b3e4d0b63-29 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-space/PLUGIN.mdl:995
- 16b3e4d0b63-30 - ignored:pre-existing - scope-of-every-op-is-explicit - packages/plugins/plugin-space/PLUGIN.mdl:1427
- 16b3e4d0b63-31 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-space/src/capabilities/navigation-handler/navigation-handler.ts:49
- 16b3e4d0b63-32 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-space/src/capabilities/navigation-handler/navigation-handler.ts:49
- 16b3e4d0b63-33 - ignored:pre-existing - subscribe-where-you-read - packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx:82
- 16b3e4d0b63-34 - ignored:intentional - business-logic-out-of-ui - packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx:202
- 16b3e4d0b63-35 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-space/src/types/SpaceOperation.ts:537
- 16b3e4d0b63-36 - ignored:pre-existing - no-casts - packages/plugins/plugin-space/src/types/SpaceSchema.ts:213
- 16b3e4d0b63-37 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/app-toolkit/src/ui/components/AppSurface/AppSurface.ts:79
- 16b3e4d0b63-38 - ignored:pre-existing - no-casts - packages/sdk/app-toolkit/src/ui/components/AppSurface/AppSurface.ts:627

## Issues

# WARN 16b3e4d0b63-1 no-try-catch-in-effect-code `packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:72`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 72-83 (`} catch (err) {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-2 empty-container-uses-empty `packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:84`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.88. The likeliest place is lines 84-95 (`</p>`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-3 stable-component-for-optional-content `packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:84`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 84-95 (`</p>`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-4 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:108`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.91. The likeliest place is lines 108-119 (`<Select.Trigger classNames='min-w-[6rem]' disabled={!canAdmit} />`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-5 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-client/src/containers/ContactPickerContainer/ContactPickerContainer.tsx:120`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.86. The likeliest place is lines 120-131 (`data-testid='contactPicker.add'`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-6 no-try-catch-in-effect-code `packages/plugins/plugin-client/src/containers/EmailInvitationContainer/EmailInvitationContainer.tsx:45`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 45-56 (`if (!hub) {`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-7 business-logic-out-of-ui `packages/plugins/plugin-client/src/containers/EmailInvitationContainer/EmailInvitationContainer.tsx:45`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.91. The likeliest place is lines 45-56 (`if (!hub) {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-8 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-client/src/containers/EmailInvitationContainer/EmailInvitationContainer.tsx:141`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.93. The likeliest place is lines 141-152 (`{t(created.newAccount ? 'email-invitation-new.message' : 'email-invitation-ex...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 16b3e4d0b63-9 no-casts `packages/plugins/plugin-client/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.84. The likeliest place is lines 1-31 (`import { type ComponentType, type LazyExoticComponent, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-10 no-try-catch-in-effect-code `packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx:35`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.93. The likeliest place is lines 35-46 (`return;`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-11 business-logic-out-of-ui `packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx:47`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.93. The likeliest place is lines 47-58 (`if (!hubClient) {`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-12 stable-component-for-optional-content `packages/plugins/plugin-client/src/containers/InvitationsContainer/InvitationsContainer.tsx:83`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.85. The likeliest place is lines 83-94 (`{available.length > 0 ? (`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-13 use-context-scoped-cancellation `packages/plugins/plugin-deck/src/capabilities/url-handler.ts:49`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 49-60 (`}`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-14 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-onboarding/dx.config.ts:91`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.80. The likeliest place is lines 91-99 (`roles: [AppSurface.Dialog],`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-15 flat-layer-composition `packages/plugins/plugin-onboarding/src/capabilities/navigation-handler.ts:25`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 25-36 (`const url = new URL(window.location.href);`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-16 event-handler-naming-convention `packages/plugins/plugin-onboarding/src/capabilities/onboarding.ts:45`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.80. The likeliest place is lines 45-56 (`await whenDeviceKnown(client, { timeout: DEVICE_TIMEOUT });`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 16b3e4d0b63-17 no-casts `packages/plugins/plugin-onboarding/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 1-11 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 16b3e4d0b63-18 no-casts `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.stories.tsx:31`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 31-45 (`const meta = {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-19 extract-non-rendering-logic-from-component `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx:173`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.89. The likeliest place is lines 173-196 (`let stopped = false;`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-20 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx:413`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.86. The likeliest place is lines 413-436 (`<Layout.Grid`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-21 no-styling-wrapper-divs `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/Welcome/Welcome.tsx:933`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.88. The likeliest place is lines 933-956 (`{...rest}`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-22 no-try-catch-in-effect-code `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:75`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 75-86 (`try {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-23 business-logic-out-of-ui `packages/plugins/plugin-onboarding/src/containers/WelcomeContainer/WelcomeScreen.tsx:75`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.88. The likeliest place is lines 75-86 (`try {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-24 no-sleep-in-test `packages/plugins/plugin-onboarding/src/onboarding-manager.test.ts:192`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 192-215 (`});`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-25 event-handler-naming-convention `packages/plugins/plugin-onboarding/src/onboarding-manager.ts:49`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.86. The likeliest place is lines 49-79 (`accountInvitationCode?: string;`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-26 one-operation-per-navigation-intent `packages/plugins/plugin-onboarding/src/onboarding-manager.ts:440`

System One judges this a likely violation of `one-operation-per-navigation-intent` (One operation call carries a navigation intent; don't chain operations that race), p=0.89. The likeliest place is lines 440-463 (`}`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-27 no-try-catch-in-effect-code `packages/plugins/plugin-onboarding/src/pending-space-invitation.ts:164`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 164-175 (`if (typeof code !== 'string' || typeof storedAt !== 'number' || Date.now() - ...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-28 use-context-scoped-cancellation `packages/plugins/plugin-onboarding/src/util.ts:135`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.82. The likeliest place is lines 135-146 (`export const whenDeviceKnown = (client: Client, { timeout }: { timeout: numbe...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-29 attribute-every-decision `packages/plugins/plugin-space/PLUGIN.mdl:995`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.87. The likeliest place is lines 995-1018 (`rejected:`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-30 scope-of-every-op-is-explicit `packages/plugins/plugin-space/PLUGIN.mdl:1427`

System One judges this a likely violation of `scope-of-every-op-is-explicit` (Say where each op's scope comes from), p=0.83. The likeliest place is lines 1427-1450 (`decision D-53: The follower names `{ identityKey, sessionId? }` in its viewin...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-31 flat-layer-composition `packages/plugins/plugin-space/src/capabilities/navigation-handler/navigation-handler.ts:49`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 49-60 (`const hasLocalIdentity = Effect.gen(function* () {`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-32 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-space/src/capabilities/navigation-handler/navigation-handler.ts:49`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 49-60 (`const hasLocalIdentity = Effect.gen(function* () {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-33 subscribe-where-you-read `packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx:82`

System One judges this a likely violation of `subscribe-where-you-read` (Reading an ECHO object or a ref in render requires a subscription), p=0.83. The likeliest place is lines 82-93 (`setInternalActiveAction(nextAction);`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-34 business-logic-out-of-ui `packages/plugins/plugin-space/src/containers/MembersContainer/MembersContainer.tsx:202`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.85. The likeliest place is lines 202-213 (`const emailInvitationData = useMemo(`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-35 operations-resolve-database-from-service `packages/plugins/plugin-space/src/types/SpaceOperation.ts:537`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 537-563 (`export const Migrate = Operation.make({`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 16b3e4d0b63-36 no-casts `packages/plugins/plugin-space/src/types/SpaceSchema.ts:213`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 213-229 (`export type CreateObject = (`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16b3e4d0b63-37 no-try-catch-in-effect-code `packages/sdk/app-toolkit/src/ui/components/AppSurface/AppSurface.ts:79`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 79-102 (`filter.bindings.some((entry: Surface.Binding) => entry.role === role && entry...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 16b3e4d0b63-38 no-casts `packages/sdk/app-toolkit/src/ui/components/AppSurface/AppSurface.ts:627`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 627-662 (`export const component = <ComponentProps = any, Component extends string = st...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `e5add47bfbb5193baf4c3d654636167d590dc8ec`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 38 violations written to fragments, 415 uncertain, 1559 clean, 0 unanswered
- left for an agentic reviewer: 127 batch(es)

```text
requests: 847 (275 verdicts re-asked with context the model requested)
estimated input tokens: 7026837
billed input tokens: 6603477 (cost $0.2773)
measured chars per token: 3.19
```

### Dismissals

- 16b3e4d0b63-7: creating the link is `Account.createInvitationLink`; the container only refreshes the cached account, as `InvitationsContainer` refreshes the invitations.
- 16b3e4d0b63-8: the error belongs to the address in the field beside it, and the block below shows a link to copy.
- 16b3e4d0b63-9: `ComponentType<any>` is how container barrels annotate a lazy container.
- 16b3e4d0b63-15: the handler runs detached, outside the module's environment, so it is given the one service it needs; there is no layer.
- 16b3e4d0b63-16, 16b3e4d0b63-25: `getAccountStatus` and `whenDialogClosed` are questions the manager asks, not event callbacks.
- 16b3e4d0b63-34: `SpaceOperation.Share` makes the invitation; the container turns its observable into the link the email form asks for.
- The other dismissed findings are about lines this pull request did not write.
