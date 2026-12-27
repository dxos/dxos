---
'@dxos/compute': minor
'@dxos/plugin-assistant': minor
---

`Agent.sendEvent({ content, target })` is the one way to give an agent work. The target is a session, a new session, or an object the event is about; for an object, an injectable `EventRouter` picks the session that works on it, and the service starts one when there is none. The trace panel gains a Sessions section that lists every agent session in the space with the objects it is associated with, drawn with `SessionList` from `@dxos/react-ui-trace`.

Breaking: `sendEvent` replaces `Agent.submitPrompt` and `Agent.enqueueMessage`. `Agent.getContext`, `addContext` and `waitForThread` are removed; read and bind context with `AiContext`. `Agent.delegate` takes the calling session first, and `Agent.delegateCurrent` delegates for the current one. `currentSession`, `currentAgent`, `currentThread`, `setAlarm`, `listSessions`, `listAgents` and `spawn` are no longer members of `Agent.Service` but functions that require `Process.ManagerService` and `Database.Service`. `AgentService.layer` drops `serviceBroker` and takes `onStart`, `router`, `createSession`, `prepareSession` and `sessionOptions`.
