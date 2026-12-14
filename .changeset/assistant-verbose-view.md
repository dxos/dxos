---
'@dxos/react-ui-assistant': minor
'@dxos/plugin-assistant': minor
---

Add a Verbose chat view: every block starts open and shows its token count, how long it took and when it was produced, and a tool call shows the model's time apart from its execution's. Separators mark where each turn begins and ends and whether it ran on this device or on EDGE, with the turn's totals at its end. `ChatThread` takes the info from its `getBlockInfo` and `getTurn` props. A streamed block the feed never records no longer sits below every later message until a reload.
