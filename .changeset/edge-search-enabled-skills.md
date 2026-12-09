---
'@dxos/assistant-toolkit': patch
'@dxos/agent-code-mode': patch
'@dxos/plugin-discord': patch
---

On EDGE, `search` now sees which skills the conversation has enabled: it declares `Agent.Service` and `Process.ManagerService`, which a host gives an operation only when it declares them. A Discord channel's chat, which binds the Discord skill, therefore finds `discord.sendDirectMessage` as enabled. A search hit for an operation hidden in code mode (`Operation.hiddenInCodeMode`, such as `space.updateObject`) is marked, and the Effect dialect's `search` leaves it out, since `Database.resolve` cannot find it there. The Discord skill's description says to link an object by `space.getObjectLink`'s Composer URL, since an `echo://` reference does not open in Discord.
