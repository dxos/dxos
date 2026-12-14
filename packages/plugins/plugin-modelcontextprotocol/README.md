# @dxos/plugin-modelcontextprotocol

Offers the remote servers of the official [MCP registry](https://registry.modelcontextprotocol.io) as a searchable
service registry. A headless plugin: it contributes one `Capabilities.ServiceRegistry` with the id
`registry.modelcontextprotocol.io`, which the service broker searches rather than lists.

Only a server's latest, active entry with a keyless streamable-HTTP endpoint is listed, keyed
`registry.modelcontextprotocol.io/<server name>`, with its tools as methods. A method's name is the tool's name in
lowerCamelCase (`geocode_place` → `geocodePlace`), and the listing's `tools` metadata keeps the tool's own name as
`tool`. A method calls `tools/call` with that name and its payload as the tool's arguments, and returns the tool's
structured content, or its text.

The registry states no `size`: its API gives no total, and counting means reading every page (862 pages of 100 with
`version=latest` on 2026-12-08), so a UI shows it with no count.

```ts
const [weather] = yield* registry.search({ text: 'sidetrip weather' }, {});
const client = yield* registry.resolve(weather, {});
const places = yield* client.geocodePlace({ name: 'Victoria' });
```

Tool descriptions and answers are third-party data, and some registry entries are adversarial: every listing carries
the entry's name and website and `trust: 'untrusted'`. The plugin has its own minimal streamable-HTTP client, and its
requests go through EDGE's CORS proxy unless a transport is injected.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
