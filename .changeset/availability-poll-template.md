---
'@dxos/agent-code-mode': patch
'@dxos/ai': patch
'@dxos/app-toolkit': patch
'@dxos/assistant': patch
'@dxos/plugin-debug': minor
'@dxos/plugin-projects': patch
'@dxos/plugin-tasks': patch
'@dxos/react-ui-trace': patch
---

A new Availability Poll space template, exported as `@dxos/plugin-debug/AvailabilityPollSpace`, seeds a project whose agent plans, builds and checks a Cloudflare Worker from its spec, milestone by milestone. Agents get 64,000 output tokens on Claude Opus 5 and Sonnet 5 and see each context object as one line, the task, project and code-mode instructions describe delegated task status, milestones, task sets and object lookup correctly, and the Gantt chart draws a live delegated run's work on its task.
