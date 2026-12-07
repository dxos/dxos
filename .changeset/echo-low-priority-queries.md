---
'@dxos/echo': minor
'@dxos/plugin-routine': patch
'@dxos/react-ui-slides': patch
---

A reactive query can be marked low priority with `.options({ priority: 'low' })`. The host re-runs it outside the batch of invalidated queries, only once no batch is pending, and at most once per window proportional to what its last run cost, so a heavy view such as a trace no longer slows every other query down. Results are the same; they may lag behind writes by up to ten seconds.

An autosized slide is fitted before it is painted, so redrawing it no longer flashes a frame at full size.
