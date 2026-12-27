---
'@dxos/compute': minor
'@dxos/plugin-assistant': minor
'@dxos/plugin-github': minor
'@dxos/react-ui-assistant': patch
'@dxos/react-ui-board': patch
'@dxos/react-ui-feed': patch
---

A chat or a project can name the folder its agents work in on each device (`@dxos/compute/Workspace`): the dev shell's Bash and Edit tools and Claude Code run there, sessions created from a project inherit its folder, and a chat whose folder is on another device is told so instead of running elsewhere. The folder is set in a chat's properties or in the project's "Code folder on this device". A folder chosen for a project before this is copied onto the project when the app starts.

A chat with a working folder follows the repository there: the agent is given its `AGENTS.md` and `CLAUDE.md`, and a list of the skills in `.agents/skills` and `.claude/skills`, which it reads with the "Read Repository Skill" operation.

Plugins can add behaviour around an agent's turns with `AssistantCapabilities.HarnessExtension`. Each chat gets its own extension, which asks for the services it uses, such as the machines, itself. `Extension.restate` is now a function of the reason and is also asked when a turn begins; it answers with texts to keep in view, none to withdraw them, or `undefined` to leave them.

Gemini models can write up to 64,000 tokens, thinking included, where a turn that needed much thought used to end without a reply. A chat with Gemini goes on after a tool call that carries no signature, which includes a chat switched to it from another model.

A parallel thread whose process died no longer reads as running, and stopping a chat ends its threads. A thread is titled by what was asked, without the notes the system adds and with a link as its label. A long task list that was hidden and shown again draws its rows, and a long chat summarized with steps on no longer fails to record its prompt.

`dx session prompt` sends a prompt or an event to a chat of an open Composer app (`DX_HOST`), waits until its agent has finished, and prints the answer.

Pull request walkthroughs are written by Gemini 4 Carbon instead of Claude Sonnet 5.

Opening a long chat blocks the page for less time: token counts of long tool results are estimated from a sample, and only where they are shown, each row is rendered once, and a chat's messages are no longer compared in pairs.

A double-click into a document on a board puts the caret at the pointer on a busy machine too, where it could stay at the top.
