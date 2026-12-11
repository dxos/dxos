---
'@dxos/ai': patch
'@dxos/plugin-debug': minor
---

A new Availability Poll space template, exported as `@dxos/plugin-debug/AvailabilityPollSpace`, seeds a project whose agent plans, builds and checks a Cloudflare Worker from its spec, milestone by milestone. Agents get 64,000 output tokens on Claude Opus 5 and Sonnet 5 and see each context object on one line; the project, task, feature-map, sandbox and code-mode instructions describe delegated task status, milestone planning, task sets, sandbox commands and object lookup correctly; and the Gantt chart draws a live delegated run's work on its task.
