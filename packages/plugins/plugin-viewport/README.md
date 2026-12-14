# @dxos/plugin-viewport

Lets the in-app assistant see what the user sees. The **Viewport** skill gives the agent three
read-only tools:

| Tool               | Operation key                                  | Returns                                                                   |
| ------------------ | ---------------------------------------------- | ------------------------------------------------------------------------- |
| Visible surfaces   | `org.dxos.operation.viewport.listSurfaces`  | Layout, attention, and each visible plank/surface with the object it shows |
| Query app graph    | `org.dxos.operation.viewport.queryGraph`       | App-graph nodes from an id, breadth first, with optional actions          |
| Screenshot surface | `org.dxos.operation.viewport.captureSurface` | A PNG of one visible surface, as an image content block for the model     |

## Locality

Every operation declares `ViewportService` (`@dxos/plugin-viewport/ViewportService`), a plain Effect tag.
Its only provider is contributed through `AppCapability.serviceProvider` in the `browser` and `tauri`
environments, so the process manager resolves it only inside the user's app window. Invoked anywhere
else (EDGE, a sandbox, a node CLI) the operations fail with `ServiceNotAvailable`.

## Shared introspection

`@dxos/plugin-viewport/introspect` holds the pure helpers (label translation, subject and action
summaries, graph walk, surface listing) and the DOM readers. plugin-debug's `snapshot` keeps its own
copy while this package is private, since a published package cannot depend on it.

See [PLUGIN.mdl](./PLUGIN.mdl) for the spec.
