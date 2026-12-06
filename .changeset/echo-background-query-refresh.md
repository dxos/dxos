---
'@dxos/echo': minor
---

A reactive query can opt into background refresh with `.options({ refresh: 'background' })`. The host re-runs it outside the batch of invalidated queries, only once no batch is pending, and at most once per window proportional to what its last run cost, so a heavy view such as a trace no longer slows every other query down. Results are the same; they may lag behind writes by up to ten seconds.
