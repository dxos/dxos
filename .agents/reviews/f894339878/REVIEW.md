---
branch: worktree-transcript-recorder-lifecycle
commit: f8943398786c535fd09dc2e6526222cea14b8f3a
base: d5b9a80866ad0f058c84d9a6587ebab4221d6a07
mode: fast
createdAt: 2026-12-08T22:29:12.590Z
isFinalized: true
groups: 79
rules: [always-on-behavior-built-in-not-a-seam, atom-family-keys, atom-lifetime-bound-to-owner, avoid-full-collection-scans, barrel-imports-not-internal-paths, batch-queries-not-n-plus-1, bounded-live-state, call-effect-api-not-promise-bridge, capability-module-layout, change-behavior-inside-existing-api, co-locate-tightly-coupled-code, code-not-in-strings, collapse-branches-via-identity-element, comment-hygiene, consistent-field-and-list-ordering, consistent-file-naming-within-folder, consistent-private-field-convention, construct-populated-dont-mutate-after, create-then-add-operations, deferred-callback-owns-its-context, delete-dead-code-after-migration, dependency-direction, deprecated-tag-must-be-accurate, device-local-state-not-in-space, diff-scoped-to-pr-purpose, dont-bend-product-for-tests, dont-leak-internal-api-through-public-surface, dont-recompute-in-reactive-closures, event-handler-naming-convention, fix-root-cause-not-symptom, flat-layer-composition, follow-existing-lazy-loading-pattern, functions-before-classes, import-as-namespace-is-all-or-nothing, inject-dependencies-via-constructor, isolate-benchmark-setup-and-flaky-tests, jsdoc-non-obvious-identifiers, keep-parallel-apis-structurally-aligned, lifecycle-owned-by-its-resource, minimal-precise-tests, name-for-general-behavior, namespace-brand-key-prefixing, no-coined-jargon, no-compat-shims, no-eager-read-before-subscribe, no-impossible-state-handling, no-mixed-promise-effect-lifecycle, no-new-knob-for-derivable-value, no-pointless-indirection, no-precision-loss-on-generic-refactor, no-premature-abstraction, no-startup-permission-prompts, no-trivial-wrappers-over-official-apis, no-unused-new-api, one-changeset-per-pr, one-name-one-export-per-concept, one-test-suite-per-module, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, prefer-branded-types-over-raw-primitives, reactive-state-via-atom-bridge, ref-collections-via-query, refactor-must-preserve-behavior, reference-definitions-by-object, reuse-existing-mechanism, reuse-shared-test-layer, schema-field-uses-platform-reference-mechanism, schema-persists-source-not-derived-duplicate, scope-multi-tenant-queries-by-space, setter-must-not-own-transaction, standalone-service-accessor, state-owned-once, store-events-not-projections, symbol-lives-in-module-of-its-concern, test-asserts-real-behavior, test-at-owning-package, test-real-scenario-not-narrower-proxy, workerd-variant-imports-conditioned-barrel]
reviewId: f894339878
---

_Clean: no issues._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

<!-- no issues -->

## Appendix

### System One pass

- model: jev-latest
- base for context: `d5b9a80866ad0f058c84d9a6587ebab4221d6a07`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 0 violations written to fragments, 118 uncertain, 118 clean, 0 unanswered
- left for an agentic reviewer: 57 batch(es)

```text
requests: 147 (91 verdicts re-asked with context the model requested)
estimated input tokens: 750578
billed input tokens: 695583 (cost $0.0292)
measured chars per token: 3.24
```
