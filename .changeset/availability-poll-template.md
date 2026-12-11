---
'@dxos/ai': patch
'@dxos/assistant': patch
'@dxos/plugin-debug': patch
'@dxos/plugin-projects': patch
'@dxos/plugin-tasks': patch
'@dxos/react-ui-trace': patch
---

A new Availability Poll space template, exported as `@dxos/plugin-debug/AvailabilityPollSpace`, seeds a project whose agent plans, builds and checks a small Cloudflare Workers app from its spec. Claude Opus 5 and Sonnet 5 get 64,000 output tokens, so a hard turn no longer ends mid-thought with no tool call. Each context object in the system prompt is one line, `- <type> <uri> "<label>"`, instead of an XML block. The project skill and task operations tell the agent that `done` on a delegated task is stored as `review`, that `createMilestone` returns `{ milestone }`, and that only `tasks-create` adds a task to a task set. The Gantt chart draws a live delegated run's work on the task in flight.
