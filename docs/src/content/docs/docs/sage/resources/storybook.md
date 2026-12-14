---
title: Storybook
description: Where to try SAGE's agents and chat live, in DXOS's Storybook.
---

The [DXOS Storybook](https://storybook.dxos.network/) runs SAGE's agents and chat on their own, outside an app. Use it
to watch a conversation, a delegation or a pipeline play out before you build one like it.

The agent stories are under `stories`:

- `stories/stories-assistant` has the chat, agents, threads and sessions, for example
  [Chat](https://storybook.dxos.network/?path=/story/stories-stories-assistant-chat-chat--default).
- `stories/stories-agent` has agents that work in a space beside its members, such as the comment and Discord agents.
- `stories/stories-brain` has memory: facts, goals and the questions an agent asks.

The components these stories build on are under `plugins/plugin-assistant` and `ui/react-ui-assistant`.
