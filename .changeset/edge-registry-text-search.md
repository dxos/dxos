---
'@dxos/plugin-host-cloudflare': patch
'@dxos/plugin-discord': patch
---

On EDGE, a registry query that names no type, such as `search`'s full-text query, now enumerates EDGE's types, skills and operations, and the registry keeps the ones that match, so an agent's `search` finds other plugins' skills and operations. The Discord skill's description names its send operation by its full DXN and says `channel` is a string, so a code-mode agent answers a Discord message without looking the operation up.
