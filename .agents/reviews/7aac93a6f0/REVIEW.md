---
branch: HEAD
commit: 7aac93a6f0592ed54155be5bcd2d6788d5baccbc
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-27T23:48:58.761Z
isFinalized: true
groups: 59
rules: [always-on-behavior-built-in-not-a-seam, avoid-full-collection-scans, barrel-imports-not-internal-paths, bounded-live-state, change-behavior-inside-existing-api, co-locate-tightly-coupled-code, code-not-in-strings, collapse-branches-via-identity-element, comment-hygiene, consistent-field-and-list-ordering, consistent-file-naming-within-folder, consistent-private-field-convention, deferred-callback-owns-its-context, delete-dead-code-after-migration, dependency-direction, deprecated-tag-must-be-accurate, diff-scoped-to-pr-purpose, dont-bend-product-for-tests, dont-leak-internal-api-through-public-surface, event-handler-naming-convention, fix-root-cause-not-symptom, flat-dispatch, follow-existing-lazy-loading-pattern, functions-before-classes, inject-dependencies-via-constructor, jsdoc-non-obvious-identifiers, keep-parallel-apis-structurally-aligned, measure-before-optimizing, mutate-echo-arrays-with-splice, name-for-general-behavior, named-durations-and-budgets, named-variants-not-undefined, namespace-brand-key-prefixing, no-coined-jargon, no-impossible-state-handling, no-mixed-promise-effect-lifecycle, no-new-knob-for-derivable-value, no-pointless-indirection, no-precision-loss-on-generic-refactor, no-premature-abstraction, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, no-unused-new-api, one-name-one-export-per-concept, options-object-with-defaults, prefer-branded-types-over-raw-primitives, ref-collections-via-query, refactor-must-preserve-behavior, retries-via-schedule-with-evidence, reuse-existing-mechanism, schema-field-uses-platform-reference-mechanism, schema-persists-source-not-derived-duplicate, scope-multi-tenant-queries-by-space, setter-must-not-own-transaction, standalone-service-accessor, state-owned-once, store-events-not-projections, symbol-lives-in-module-of-its-concern, vendor-code-in-vendor-extension]
reviewId: 7aac93a6f0
---

_Clean: no issues._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

<!-- no issues -->

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 0 violations written to fragments, 60 uncertain, 69 clean, 0 unanswered
- left for an agentic reviewer: 38 batch(es)

```text
requests: 73 (26 verdicts re-asked with context the model requested)
estimated input tokens: 493061
billed input tokens: 469751 (cost $0.0197)
measured chars per token: 3.15
```
