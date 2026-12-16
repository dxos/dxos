# @dxos/plugin-apify

Offers the actors of the [Apify Store](https://apify.com/store) as a searchable service registry. A headless plugin:
it contributes one `Capabilities.ServiceRegistry` with the id `apify.com`, which the service broker searches rather
than lists.

Each listing is keyed `apify.com/<username>/<name>` with one method, `run`, and states its price (`priceUsd`,
`pricingModel`, and the normalised `pricing`), so an agent can choose an actor that fits a budget:

```ts
const cheap = (yield* registry.search({ text: 'google maps', limit: 20 }, {})).filter((listing) =>
  filterMatchValue(Filter.props({ priceUsd: Filter.lte(0.002) }).ast, listing.metadata),
);
```

`run` starts the actor synchronously with the payload as its input and returns its dataset. It is billed to the Apify
account whose access token is stored in the calling space as an `AccessToken` with the source `apify.com`; with none,
the call fails saying to add one. Tests never reach Apify: a run costs money.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
