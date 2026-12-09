---
'@dxos/echo': patch
'@dxos/plugin-registry': patch
---

The Services page opens on a Recommended tab: about a dozen well-known listings, looked up by key through the service broker's search, so showing them reads metadata and calls nothing. Typing moves to the All tab, which searches every registry and lists the recommended matches first. The cards are the standard masonry at one fixed width, the selected listing opens in a fixed-width pane beside them, and the registries moved from a chip strip into the page's Registries companion. The list of keys is exported as `@dxos/plugin-registry/RecommendedServices`.

When one model response makes several tool calls, the chat's tool panel now answers each call with the result that carries its id. Before, every result went to the latest unanswered call, so rows showed each other's labels and results.
