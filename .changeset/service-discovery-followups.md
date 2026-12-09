---
'@dxos/echo': patch
'@dxos/plugin-registry': patch
---

While its search box is empty, the Services page shows about a dozen recommended listings, looked up by key through the service broker's search, so showing them reads metadata and calls nothing. Typing searches every registry and lists the recommended matches first. The services and the registries use the plugin registry's card grid and cards: each service card states its cost and whether it is free or paid, and a button opens its methods. The selected listing opens in a fixed-width pane beside the cards, and the registries moved from a chip strip into the page's Registries companion, each showing its size as "N services". The list of keys is exported as `@dxos/plugin-registry/RecommendedServices`.

When one model response makes several tool calls, the chat's tool panel now answers each call with the result that carries its id. Before, every result went to the latest unanswered call, so rows showed each other's labels and results.
