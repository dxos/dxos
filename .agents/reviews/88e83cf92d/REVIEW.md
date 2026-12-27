---
branch: claude/discord-skill-agent-can-enable
commit: 88e83cf92d42cebf6f74a68a7f02a7ffac6183bf
base: f6c6a70b2d67df216597783384461e35d373ad27
mode: fast
createdAt: 2026-12-08T15:09:28.568Z
isFinalized: true
groups: 96
rules: [effect-fn-not-hand-wrapped-gen, errors-extend-base-error, import-as-namespace-is-all-or-nothing, no-try-catch-in-effect-code]
reviewId: 88e83cf92d
---

_1 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 88e83cf92d-1 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/dialect-effect.ts:258
- 88e83cf92d-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/mcp-server/src/McpServer.ts:450
- 88e83cf92d-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/mcp-server/src/McpServer.ts:1063
- 88e83cf92d-4 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/mcp-server/src/McpServer.ts:1317

## Issues

# ERROR 88e83cf92d-1 errors-extend-base-error `packages/core/compute/agent-code-mode/src/dialect-effect.ts:258`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 258-262 (`class ArgumentError extends Schema.TaggedError<ArgumentError>('ArgumentError'...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 88e83cf92d-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/mcp-server/src/McpServer.ts:450`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 450-466 (`const dispatch = (`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 88e83cf92d-3 no-try-catch-in-effect-code `packages/core/compute/mcp-server/src/McpServer.ts:1063`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 1063-1087 (`export const describeSpace = (spaceId: string, space: DescribableSpace | unde...`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 88e83cf92d-4 import-as-namespace-is-all-or-nothing `packages/core/compute/mcp-server/src/McpServer.ts:1317`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1317-1335 (`export const toolkit = McpServer$.toolkit;`, location confidence 0.44). Judged with added `public-api` context after a first pass of 0.65. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `f6c6a70b2d67df216597783384461e35d373ad27`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 4 violations written to fragments, 230 uncertain, 158 clean, 0 unanswered
- left for an agentic reviewer: 78 batch(es)

```text
requests: 270 (134 verdicts re-asked with context the model requested)
estimated input tokens: 3059062
billed input tokens: 2875470 (cost $0.1208)
measured chars per token: 3.19
```
