# @dxos/plugin-cloudflare-ai

Offers the text-to-video models of Cloudflare's AI catalog as discoverable services. A headless plugin: it provides
plugin-studio's `VideoGenerator` contract once per model, each stating its price per second, so an agent finds the
models through the service broker and chooses one that fits a budget.

```ts
const affordable = yield* ServiceBroker.query(
  VideoGenerator.Contract,
  Filter.props({ pricePerSecond: Filter.lte(0.05) }),
);
const clip = yield* (yield* affordable[0]).generate({ prompt: 'A paper boat on a pond', duration: 5 });
```

Runs are billed to the Cloudflare account connected through `@dxos/plugin-cloudflare`, which needs unified billing
credits (Cloudflare dashboard, AI Gateway).

## Catalog

Cloudflare publishes each model's price and input schema as docs pages, with no catalog API for third-party models.
`moon run plugin-cloudflare-ai:update-catalog` rebuilds `src/catalog/catalog.json` from them.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
