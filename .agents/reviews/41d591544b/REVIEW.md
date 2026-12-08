---
branch: worktree-transcript-recorder-lifecycle
commit: 41d591544b4f31564f42fa86649773b16fc390fb
base: d5b9a80866ad0f058c84d9a6587ebab4221d6a07
mode: fast
createdAt: 2026-12-08T22:22:25.949Z
isFinalized: true
groups: 83
rules: [atom-lifetime-bound-to-owner, no-sleep-in-test, no-try-catch-in-effect-code]
reviewId: 41d591544b
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 41d591544b-1 - resolved - no-sleep-in-test - packages/plugins/plugin-transcription/src/transcript-recorder.test.ts:65
- 41d591544b-2 - resolved - atom-lifetime-bound-to-owner - packages/plugins/plugin-transcription/src/transcript-recorder.ts:31
- 41d591544b-3 - resolved - no-try-catch-in-effect-code - packages/plugins/plugin-transcription/src/transcript-recorder.ts:79

## Issues

# WARN 41d591544b-1 no-sleep-in-test `packages/plugins/plugin-transcription/src/transcript-recorder.test.ts:65`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 65-71 (`const until = async (condition: () => boolean) => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 41d591544b-2 atom-lifetime-bound-to-owner `packages/plugins/plugin-transcription/src/transcript-recorder.ts:31`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.95. The likeliest place is lines 31-42 (`export class TranscriptRecorder<Target, Track extends { stop(): void } = Medi...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 41d591544b-3 no-try-catch-in-effect-code `packages/plugins/plugin-transcription/src/transcript-recorder.ts:79`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 79-90 (`transcriber.start();`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d5b9a80866ad0f058c84d9a6587ebab4221d6a07`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 127 uncertain, 110 clean, 0 unanswered
- left for an agentic reviewer: 65 batch(es)

```text
requests: 150 (94 verdicts re-asked with context the model requested)
estimated input tokens: 733733
billed input tokens: 682398 (cost $0.0287)
measured chars per token: 3.23
```
