---
'@dxos/assistant': minor
---

A prompt queued while the agent's turn is running tools now joins that turn after the tool results, before the next model call, so a correction steers the work in progress instead of waiting for the turn to end. Queued prompts in the chat show "Send now" as a text action beside "Remove".
