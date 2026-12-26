---
'@dxos/ai': minor
'@dxos/assistant': minor
'@dxos/compute': minor
'@dxos/plugin-assistant': minor
'@dxos/plugin-dev-shell': minor
'@dxos/react-ui': patch
---

A chat or a project can name the folder its agents work in on each device (`@dxos/compute/Workspace`): the dev shell's Bash and Edit tools and Claude Code run there, sessions created from a project inherit its folder, and a chat whose folder is on another device is told so instead of running elsewhere. The folder is set in a chat's properties or in the project's "Code folder on this device".

Plugins can add behaviour around an agent's turns with `AssistantCapabilities.HarnessExtension`. Each chat gets its own extension, which can reach the chat's machine and folder. `Extension.restate` is now a function of the reason and is also asked when a turn begins; a text the model already has in view is not repeated. A long chat that was summarized with steps on no longer fails to record the prompt it was answering.

A chat with a working folder follows the repository there: the agent is given its `AGENTS.md` and `CLAUDE.md`, and a list of the skills in `.agents/skills` and `.claude/skills`, which it reads with `repo_skill`.

Gemini models can write up to 64,000 tokens, thinking included. They were held to 8,192, so a turn that needed much thought ended without a reply.

Gemini 4 Carbon, Gemini 4 Neon, Gemini Helium and Gemini 3.5 Flash-Lite are in the model catalog as EDGE models, so Composer's model picker offers them.

A parallel thread whose process died no longer reads as running: the next prompt ends it and keeps what it did. Stopping a chat ends its threads too. A thread is titled by what was asked, without the notes the system adds and with a link as its label. A long task list that was hidden and shown again draws its rows. A chat with Gemini goes on after a tool call that carries no signature, which includes a chat switched to it from another model.
