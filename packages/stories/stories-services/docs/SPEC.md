# Unified services: specification

Status: draft, written in discussion. [DESIGN.md](./DESIGN.md) is the proposal and the spike's
results; this file records what is decided about the unified shape. Nothing here is built unless
DESIGN.md says so.

## Scope

One service model for three places that each have their own today:

- **The client services stack.** About 75 layer specs in
  `packages/sdk/client-services/src/internal/services/layer-specs.ts`, built by the worker.
- **The app stack.** `Capabilities.LayerSpec` contributions, built by the process-manager plugin.
- **EDGE.** A plugin bundle gets its services per invocation, with no stack.

The same service definitions must be able to run on EDGE.

## Decisions

Each decision names who made it. A proposal is not a decision.

| Id  | Decision                                                                                                        | By                      |
| --- | --------------------------------------------------------------------------------------------------------------- | ----------------------- |
| S-1 | A service has one of four lifecycles: `application`, `space`, `process`, `call`.                                | dmaretskyi, 2026-11-30  |
| S-2 | A host need not support every lifecycle. EDGE does not support `application`.                                   | dmaretskyi, 2026-11-30  |
| S-3 | A contract keeps its shape (methods, properties, events). The RPC group is derived from the shape.              | dmaretskyi, 2026-11-30  |
| S-4 | A contract may replace the default client with its own stub. The stub is a layer, and it may have requirements. | dmaretskyi, 2026-11-30  |
| S-5 | A stub has a lifecycle of its own, declared apart from the provider's.                                          | dmaretskyi, 2026-11-30  |
| S-6 | A stub's requirements resolve in the consumer's stack. They do not show in the consumer's Effect type.          | dmaretskyi, 2026-11-30  |
| S-7 | The layer spec goes away. Every layer spec becomes a service provider.                                          | dmaretskyi, 2026-11-30  |
| S-8 | A spec that exists for its side effect provides an empty tag. Tentative.                                        | dmaretskyi, 2026-11-30  |
| S-9 | A service provider can declare requirements on other services.                                                  | dmaretskyi, 2026-11-30  |

## Lifecycle

A lifecycle says when a provider is built and when it is disposed.

| Lifecycle     | Built                         | Disposed                    | Client hosts | EDGE          |
| ------------- | ----------------------------- | --------------------------- | ------------ | ------------- |
| `application` | Once per host                 | When the host closes        | Yes          | Not supported |
| `space`       | Once per space                | When the space slice closes | Yes          | Open          |
| `process`     | Once per process              | When the process ends       | Yes          | Open          |
| `call`        | For each call of the service  | When the call returns       | Open         | Yes           |

- **`application` is excluded from EDGE by design (S-2).** It would be one instance for every
  space and every person: a global singleton. A provider that declares `application` does not
  activate in an EDGE host, and the catalog gives that as the reason.
- **`call` is the Cloudflare entrypoint model.** The host builds the provider for one call and
  disposes it when the call returns, as a `WorkerEntrypoint` is. A streaming method keeps the
  provider alive until its stream ends.
- **A `call` provider has no properties and no events.** Both outlive a call. Whether a contract
  with properties may have a `call` provider at all is open.
- **Not every cell of the table will be implemented.** The three client lifecycles exist today as
  layer-spec affinities. `call` is new. Which of them each host supports is decided per host.

## Contract

A contract is a key, a version and a shape. The spike's `Service.make` is this (S-3).

- **The shape is the definition.** Methods carry a payload schema and a result schema, and may
  stream. Properties and events carry one schema each.
- **The RPC group is derived.** One rpc per method, two per property (`get`, `watch`), one per
  event. No contract is written as an `RpcGroup` by hand.
- **The 18 client service groups are written by hand today.** Moving one to a shape changes its
  rpc tags (`DataService.subscribe` becomes `<key>/call/subscribe`). That is a wire change between
  a tab and the worker. Whether the derived tags are configurable, or the change is accepted, is
  open.

## Client stub

S-4, S-5 and S-6 are decided. The wire tag and the rule that a provider implements only the wire
shape are proposed.

The default client of a contract is the sum of its shape: each method, property and event as a
member. A rich service does not look like that. `Database.Service` has an entity manager and a
working set, and uses RPC underneath.

- **A contract may declare a stub.** The stub is a `Layer` that provides the contract's tag and
  requires the wire client. A consumer that yields the contract gets the stub's service, not the
  default client.
- **The wire client has its own tag.** `Service.wire(contract)` is the thin client. The stub
  requires it; a consumer may also yield it directly.
- **A stub's requirements resolve in the consumer's stack (S-6).** A handler lists only the
  contract, `services: [Database.Service]`, and its Effect type does not name what the stub
  needs. A stub whose requirement nothing provides fails with `ServiceNotAvailableError` naming
  the missing tag, as a pruned layer spec does. The requirements are typed where someone composes
  the stub's layer by hand, as a test does.
- **A provider always implements the wire shape.** It never implements the rich API. The stub
  runs on top in every binding, in memory included, so a rich service has one code path.
- **A stub has a lifecycle of its own (S-5).** It holds state in the consumer's host, and that
  state does not follow the provider's lifecycle. `Database.Service` is a `space` stub over a wire
  that is `application` in the worker and `call` on EDGE. A contract with a stub therefore
  declares a lifecycle twice: the stub's in the contract, the provider's in each provider.

## Provider

S-7 and S-9 are decided and S-8 is tentative. The signature below is proposed.

A provider is what a layer spec is today, plus the contract it serves. The stack has one input
type.

**The layer spec goes away (S-7).** `LayerSpec` in `@dxos/compute`, the `Capabilities.LayerSpec`
capability and `AppCapability.layerSpec` are all removed once their call sites are providers. No
alias or re-export is left behind. `LayerStack` keeps its job and takes providers as its input.

```ts
export const SummarizerProvider = Service.provide(Summarizer, {
  lifecycle: 'call',
  requires: [AiService.AiService],
  make: (context) => Layer.effect(Service.wire(Summarizer), /* Effect of Client<S> */),
});
```

| | Layer spec today | Service provider |
| --- | --- | --- |
| Provides | Any number of Effect tags | One contract |
| Wire form | None | The contract's derived RPC group, registered on the stack's router |
| Lifetime | `affinity`: three values | `lifecycle`: the same three and `call` |

`requires`, `make(context)` returning a `Layer`, lazy build, pruning and `eager` carry over.

The three kinds of spec that exist today map as follows:

| Kind | Example | Becomes |
| --- | --- | --- |
| Provides a service others call | `DataServiceSpec`, `SqlLayerSpec` | A provider of a contract with a shape |
| Provides an in-memory tag that stays in its host | `SpaceManagerSpec`, `KeyringSpec` | A provider of a local contract: a typed key with no schema |
| Provides nothing; exists for its side effect | `StorageLifecycleSpec`, `MeshReplicatorRegistrationSpec` | A provider of an empty tag (S-8) |

- **A provider declares the services it requires (S-9).** `requires` lists them, and `make`
  returns a `Layer` whose requirements are exactly those services. The stack resolves each one
  before it builds the provider, and prunes the provider when one is absent. The spike's provider
  cannot do this: its `make` returns an `Effect` with no requirements, so it reaches only host
  features.
- **An empty tag is a local contract with nothing in it.** The side effect gets a key, so the
  catalog lists it and another provider can require it to order itself after it.
- **`eager` stays.** Nothing asks for an empty tag, so the stack still has to build it when its
  slice starts.
- **The 18 rpc registration specs are not this kind.** They disappear, because serving is part of
  a provider.
- **A provider serves one contract.** A spec that provides several tags today, as
  `DevtoolsHostSpec` does, splits into one provider per tag.
- **A host feature is an ambient tag in `requires`.** DESIGN.md's `needs` list is not carried
  over. A provider whose ambient tag is absent is pruned, and the catalog reports the tag.

## Open

1. Whether a stub may require other contracts' wires (`Database.Service` needs `DataService` and
   `QueryService`), or whether such a service is a separate local provider and not a stub.
2. Whether a method's shape carries an error schema. The spike sends every failure as
   `{ message }`.
3. How a handler reads the caller's context (identity, plugin key): a yielded service, or an
   argument.
4. The `space` and `process` lifecycles on EDGE.
5. The rpc tag change for the 18 client service groups.
