# @dxos/plugin-apis-guru

Offers the [APIs.guru](https://apis.guru) directory of public OpenAPI definitions (about 2,500 APIs) as a searchable
service registry. A headless plugin: it contributes one `Capabilities.ServiceRegistry` with the id `apis.guru`, which
the service broker searches rather than lists.

Each listing is keyed `apis.guru/<directory id>` and has one method per operation of the API's definition, named in
lowerCamelCase: its `operationId` (`Province` → `province`), or its method and path without parameters or format
suffix (`GET /addresses.{outputFormat}` → `getAddresses`); the metadata's `operations` keeps each one's own name as
`operation`. Its metadata states `auth` (`none`, `apiKey`, `oauth2`, ...) from the definition's
security requirements, so an agent can look for APIs that need no key, and describes each operation's parameters.

```ts
const [geocoder] = yield* registry.search({ text: 'geocoder', limit: 1 }, {});
const client = yield* registry.resolve(geocoder, {});
const places = yield* client.getAddresses({ outputFormat: 'json', addressString: 'Victoria BC' });
```

A method takes one flat object: each field fills the path, query or header parameter of the same name, and `body` is
sent as the JSON request body. Requests go through EDGE's CORS proxy unless a transport is injected.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
