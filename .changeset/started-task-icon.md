---
'@dxos/app-toolkit': minor
'@dxos/plugin-tasks': minor
---

A started task or step spins only while an agent is at work on it, and shows an hourglass otherwise. `TaskList.Root` takes the ids of the items being worked on as `working`, and `TaskProperties` takes `working` for its task; without them a started status is an hourglass. `useWorkingTasks` and `useSessionRunning` from `@dxos/app-toolkit/Hooks` read which tasks and sessions are being worked on from the app's processes.
