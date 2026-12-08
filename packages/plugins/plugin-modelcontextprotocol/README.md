# @dxos/plugin-modelcontextprotocol

Offers the remote servers of the official [MCP registry](https://registry.modelcontextprotocol.io) as a searchable
service registry. A headless plugin: it contributes one `Capabilities.ServiceRegistry` with the id
`registry.modelcontextprotocol.io`, which the service broker searches rather than lists.

Only a server's latest, active entry with a keyless streamable-HTTP endpoint is listed, keyed
`registry.modelcontextprotocol.io/<server name>`, with its tools as methods. A method calls `tools/call` with its
payload as the tool's arguments and returns the tool's structured content, or its text.

```ts
const [weather] = yield* registry.search({ text: 'sidetrip weather' }, {});
const client = yield* registry.resolve(weather, {});
const places = yield* client.geocode_place({ name: 'Victoria' });
```

Tool descriptions and answers are third-party data, and some registry entries are adversarial: every listing carries
the entry's name and website and `trust: 'untrusted'`. The plugin has its own minimal streamable-HTTP client, and its
requests go through EDGE's CORS proxy unless a transport is injected.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
