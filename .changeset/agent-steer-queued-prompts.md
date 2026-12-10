---
'@dxos/assistant': minor
---

A prompt queued while the agent's own turn on the main thread is running tools now joins that turn after the tool results, before the next model call, so a correction steers the work in progress instead of waiting for the turn to end. With parallel threads on, or on a producer that does not take up queued prompts (code mode, the Claude Agent SDK), queued prompts still wait for their own turn. Queued prompts in the chat show "Send now" as a text action beside "Remove".
