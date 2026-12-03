---
'@dxos/echo': minor
'@dxos/plugin-markdown': minor
---

DevTools: the Services panel gains a dependency graph drawn on the canvas, with each provider shown as its service card and each requirement as an arrow, framed by host. It opens as a full article with a choice of semantic, depth, layered, ranked and force layouts. `ServiceCard` takes `requirements={false}` to omit its requirement rows.
