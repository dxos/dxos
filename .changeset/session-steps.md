---
'@dxos/assistant': minor
'@dxos/agent-runtime': minor
'@dxos/plugin-assistant': minor
'@dxos/react-ui-task': minor
'@dxos/types': minor
---

An agent's goals are now steps: light tasks of one session, each part of another step, of one of the session's tasks, or of the session itself. A chat shows its tasks and steps as one tree above the prompt, with the time spent on each, which counts up while the item is worked on and stops when it is finished. `TaskList` takes `steps`, `timings` and an `anchor`, and has a `time` column; `Task.statusChangedAt` says when a task took its status.

Breaking: `Goals` in `@dxos/assistant` is `Steps`, its tools are `step_add`, `step_update` and `step_list`, and `Goals.extension(feed, db)` is `Steps.extension({ chat, feed, db })`. `ExtensionOptions.goals` and the assistant's `goals` setting are `steps`, so a person who had turned goals on turns steps on once. `Chat.Goals` is gone: the tasks above `Chat.Prompt` include the steps. Goals already in a conversation are read as steps.
