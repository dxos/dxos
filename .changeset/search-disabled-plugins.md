---
'@dxos/assistant-toolkit': minor
---

The Skill Manager's `search` also lists plugins that are installed but not enabled (`kind: 'plugin'`, `enabled: false`), matched on their name, description and tags. The new `askToEnablePlugin` operation never enables a plugin: it returns the `plugin-prompt` surface for the agent to put in its reply, and the user's click on that card enables it. A host without the registry plugin lists no disabled plugins.
