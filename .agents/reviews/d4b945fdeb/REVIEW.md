---
branch: claude/space-ops-on-edge
commit: d4b945fdeb3683ae400d6299ce8a1a48c5ccacbc
base: 5fce446da0532cda43469a32b4181269eef15df7
mode: fast
createdAt: 2026-12-15T09:56:03.420Z
isFinalized: true
groups: 95
rules: [call-effect-api-not-promise-bridge, extract-non-rendering-logic-from-component, flat-layer-composition, namespace-brand-key-prefixing, no-try-catch-in-effect-code, operations-resolve-database-from-service, reuse-existing-mechanism]
reviewId: d4b945fdeb
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d4b945fdeb-1 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-agent/src/brain/testing.ts:77
- d4b945fdeb-2 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-agent/src/brain/testing.ts:89
- d4b945fdeb-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-space/src/containers/CreateSpaceDialog/CreateSpaceDialog.tsx:47
- d4b945fdeb-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-space/src/containers/SpaceSettingsContainer/SpaceSettingsContainer.tsx:203
- d4b945fdeb-5 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-space/src/errors.ts:8
- d4b945fdeb-6 - resolved - reuse-existing-mechanism - packages/plugins/plugin-space/src/errors.ts:14
- d4b945fdeb-7 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-space/src/types/SpaceOperation.ts:369

## Issues

# WARN d4b945fdeb-1 flat-layer-composition `packages/plugins/plugin-agent/src/brain/testing.ts:77`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 77-88 (`export const makeTestBrain = ({ wake = 'session', now }: TestBrainOptions = {...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN d4b945fdeb-2 call-effect-api-not-promise-bridge `packages/plugins/plugin-agent/src/brain/testing.ts:89`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.83. The likeliest place is lines 89-100 (`currentTimeMillisUnsafe: () => now(),`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN d4b945fdeb-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-space/src/containers/CreateSpaceDialog/CreateSpaceDialog.tsx:47`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.88. The likeliest place is lines 47-58 (`.map((template) => ({ ...template, icon: getTemplateIcon(template), glyph: ge...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN d4b945fdeb-4 no-try-catch-in-effect-code `packages/plugins/plugin-space/src/containers/SpaceSettingsContainer/SpaceSettingsContainer.tsx:203`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 203-214 (`const handleMigrateSpaceRoot = useCallback(async () => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN d4b945fdeb-5 namespace-brand-key-prefixing `packages/plugins/plugin-space/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 8-13 (`export class NoIdentityError extends BaseError.extend(`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN d4b945fdeb-6 reuse-existing-mechanism `packages/plugins/plugin-space/src/errors.ts:14`

System One judges this a likely violation of `reuse-existing-mechanism` (Extend an existing mechanism instead of adding a parallel one), p=0.83. The likeliest place is lines 14-22 (`export class DefaultSpaceDeletionError extends BaseError.extend(`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN d4b945fdeb-7 operations-resolve-database-from-service `packages/plugins/plugin-space/src/types/SpaceOperation.ts:369`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 369-392 (`export const OpenObjectForm = Operation.make({`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5fce446da0532cda43469a32b4181269eef15df7`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 248 uncertain, 228 clean, 0 unanswered
- left for an agentic reviewer: 74 batch(es)

```text
requests: 296 (138 verdicts re-asked with context the model requested)
estimated input tokens: 2146274
billed input tokens: 2046643 (cost $0.0860)
measured chars per token: 3.15
```
