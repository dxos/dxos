---
branch: dm/coding-7-repository
commit: a85de9ca9c05d157ec087d2d3fcf7ae5abce34ec
base: refs/p7/14972
mode: fast
createdAt: 2026-12-30T14:51:13.856Z
isFinalized: true
groups: 159
rules: [attribute-every-decision, declare-optional-services-with-noop-layers, import-as-namespace-is-all-or-nothing, namespace-brand-key-prefixing, no-mixed-promise-effect-lifecycle, no-unused-new-api, test-real-scenario-not-narrower-proxy]
reviewId: a85de9ca9c0
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a85de9ca9c0-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- a85de9ca9c0-2 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-assistant/src/hooks/useContextBinder.ts:45
- a85de9ca9c0-3 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-coding/src/errors.ts:8
- a85de9ca9c0-4 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-coding/src/repository/extensions.test.ts:41
- a85de9ca9c0-5 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-coding/src/repository/extensions.ts:42
- a85de9ca9c0-6 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-coding/src/skills/index.ts:1
- a85de9ca9c0-7 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-coding/src/types/CodingOperation.ts:18

## Issues

# WARN a85de9ca9c0-1 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.87. The likeliest place is lines 985-1008 (````mdl`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN a85de9ca9c0-2 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-assistant/src/hooks/useContextBinder.ts:45`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.81. The likeliest place is lines 45-54 (`setBinder(binder);`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN a85de9ca9c0-3 namespace-brand-key-prefixing `packages/plugins/plugin-coding/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.86. The likeliest place is lines 8-12 (`export class RepositorySkillNotFoundError extends BaseError.extend(`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN a85de9ca9c0-4 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-coding/src/repository/extensions.test.ts:41`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 41-52 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.50). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN a85de9ca9c0-5 declare-optional-services-with-noop-layers `packages/plugins/plugin-coding/src/repository/extensions.ts:42`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.86. The likeliest place is lines 42-53 (`const folderOf = Effect.fnUntraced(function* (`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN a85de9ca9c0-6 no-unused-new-api `packages/plugins/plugin-coding/src/skills/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.84. The likeliest place is lines 1-6 (`export { default as RepositorySkill } from './repository-skill.ts';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN a85de9ca9c0-7 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-coding/src/types/CodingOperation.ts:18`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 18-29 (`export const ReadRepositorySkill = Operation.make({`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Why each finding was dismissed

- 1: the lines named are older operations; the one decision this PR adds there (D-97) has `by` and `for`.
- 2: the hook's promises are older than this PR, which only adds the contributed skills to it.
- 3: an error's name, not a brand or an annotation key; it follows the plugin's other errors.
- 4: the suite tests the extensions on a real folder and shell; `plugin.test.ts` drives the whole app, skill and operation included.
- 5: an extension asks for the machines with `Effect.serviceOption`, as `Extension.Definition` states, and the session's process does not offer the identity service, so the device's key is passed in.
- 6: `skill-definition.ts` and `repository.ts` of `src/capabilities` use it.
- 7: the directive, the file's name, the re-export and every import agree.

### System One pass

- model: jev-latest
- base for context: `refs/p7/14972`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 319 uncertain, 545 clean, 0 unanswered
- left for an agentic reviewer: 88 batch(es)

```text
requests: 461 (221 verdicts re-asked with context the model requested)
estimated input tokens: 2473890
billed input tokens: 2317680 (cost $0.0973)
measured chars per token: 3.20
```
