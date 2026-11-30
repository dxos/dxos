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

## Model

There are three things.

| Thing    | What it is                                                              | Crosses a host boundary |
| -------- | ----------------------------------------------------------------------- | ----------------------- |
| Contract | A key, a version and a shape, made by `Service.make`. Also an Effect tag. | Yes, always by RPC      |
| Tag      | A plain Effect service tag.                                             | No, never               |
| Provider | An id, a lifecycle, the tags it requires, the one tag it provides, and a `Layer`. | Not applicable |

A rich service such as the database is a plain tag. The provider that builds it requires a
contract. Nothing in the contract knows about the rich service.

## Decisions

Each decision names who made it. A proposal is not a decision.

| Id   | Decision                                                                                                  | By                     |
| ---- | --------------------------------------------------------------------------------------------------------- | ---------------------- |
| S-1  | A service has one of four lifecycles: `application`, `space`, `process`, `call`.                          | dmaretskyi, 2026-11-30 |
| S-2  | A host need not support every lifecycle. EDGE does not support `application`.                             | dmaretskyi, 2026-11-30 |
| S-3  | A contract keeps its shape (methods, properties, events). The RPC group is derived from the shape.        | dmaretskyi, 2026-11-30 |
| S-7  | The layer spec goes away. Every layer spec becomes a service provider.                                    | dmaretskyi, 2026-11-30 |
| S-9  | A service provider can declare requirements on other services.                                            | dmaretskyi, 2026-11-30 |
| S-10 | A contract is always reached by RPC. It has no stub override and no local variant.                        | dmaretskyi, 2026-11-30 |
| S-11 | A plain Effect tag is always local to its host. A provider may require and provide plain tags.            | dmaretskyi, 2026-11-30 |
| S-12 | A rich service is a plain tag. A client-side provider builds it from the contract it requires.            | dmaretskyi, 2026-11-30 |
| S-13 | A provider has an id. One tag may have several providers, which are different implementations.            | dmaretskyi, 2026-11-30 |
| S-14 | A provider provides exactly one tag. `Service.provide` takes that tag.                                    | dmaretskyi, 2026-11-30 |
| S-8  | A provider that exists for its side effect provides an empty tag, which names it. Reinstated by S-14.     | dmaretskyi, 2026-11-30 |

Withdrawn on 2026-11-30, replaced by S-10 to S-12:

| Id  | Was                                                                          | Why withdrawn                                                         |
| --- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| S-4 | A contract may replace the default client with its own stub layer.           | A provider that supplied the rich service directly skipped the stub.  |
| S-5 | A stub has a lifecycle of its own.                                           | There is no stub. The client-side provider has a lifecycle, as any does. |
| S-6 | A stub's requirements resolve in the consumer's stack.                       | There is no stub. A provider's requirements resolve in its own stack. |

## Lifecycle

A lifecycle says when a provider is built and when it is disposed.

| Lifecycle     | Built                        | Disposed                    | Client hosts | EDGE          |
| ------------- | ---------------------------- | --------------------------- | ------------ | ------------- |
| `application` | Once per host                | When the host closes        | Yes          | Not supported |
| `space`       | Once per space               | When the space slice closes | Yes          | Open          |
| `process`     | Once per process             | When the process ends       | Yes          | Open          |
| `call`        | For each call of the service | When the call returns       | Open         | Yes           |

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

```ts
export const DataService = Service.make('org.dxos.service.data', {
  version: '0.1.0',
  methods: {
    subscribe: { payload: SubscribeRequest, success: DocumentUpdates, stream: true },
    update: { payload: UpdateRequest, success: Schema.Void },
    execQuery: { payload: QueryRequest, success: QueryResponse, stream: true },
  },
});
```

- **The shape is the definition.** Methods carry a payload schema and a result schema, and may
  stream. Properties and events carry one schema each.
- **The RPC group is derived.** One rpc per method, two per property (`get`, `watch`), one per
  event. No contract is written as an `RpcGroup` by hand.
- **A contract is an Effect tag.** Its service type is the spike's `Client<S>`: each method,
  property and event as a member. A consumer yields it; a provider provides it.
- **A contract has one client (S-10).** There is no way to replace it, and no contract without a
  shape. What `DESIGN.md` calls a local contract is a plain tag.
- **The 18 client service groups are written by hand today.** Moving one to a shape changes its
  rpc tags (`DataService.subscribe` becomes `<key>/call/subscribe`). That is a wire change between
  a tab and the worker. Whether the derived tags are configurable, or the change is accepted, is
  open.

## Tag

A plain Effect tag is a service that stays in its host (S-11).

```ts
export class Database extends Context.Service<Database, DatabaseApi>()('@dxos/echo/Database') {}
```

- **Nothing about it changes.** `Database.Service`, `SpaceManagerService` and `KeyringApiService`
  are plain tags today and stay as they are.
- **It is never served.** No host can bind to another host's plain tag.

## Provider

A provider is what a layer spec is today (S-7), with `lifecycle` in place of `affinity`.

```ts
// Worker: implements the contract from the echo host.
export const DataServiceProvider = Service.provide(DataService, {
  id: 'org.dxos.client-services.provider.data',
  lifecycle: 'application',
  requires: [EchoHostService],
  make: () => Layer.effect(DataService, /* subscribe, update, execQuery over echoHost */),
});

// Client side: builds the rich service from the contract (S-12).
export const DatabaseProvider = Service.provide(Database, {
  id: 'org.dxos.echo.provider.database',
  lifecycle: 'space',
  requires: [DataService],
  make: ({ space }) =>
    Layer.effect(
      Database,
      Effect.gen(function* () {
        const rpc = yield* DataService;
        const workingSet = yield* WorkingSet.make(space, rpc);
        return { add: workingSet.add, query: /* ... */, flush: /* ... */ };
      }),
    ),
});

// Test: the rich service with no contract behind it.
export const InMemoryDatabaseProvider = Service.provide(Database, {
  id: 'org.dxos.echo.provider.database-memory',
  lifecycle: 'space',
  requires: [],
  make: () => Layer.sync(Database, () => /* a Map */),
});
```

A consumer is the same whichever provider its host has:

```ts
const handler = Effect.gen(function* () {
  const db = yield* Database;
  db.add(Obj.make(Task, { title: 'Write the spec' }));
  yield* db.flush();
});
```

- **The layer spec goes away (S-7).** `LayerSpec` in `@dxos/compute`, the `Capabilities.LayerSpec`
  capability and `AppCapability.layerSpec` are removed once their call sites are providers. No
  alias or re-export is left behind. `LayerStack` keeps its job and takes providers as its input.
- **A provider declares what it requires (S-9).** `requires` lists contracts and plain tags, and
  `make` returns a `Layer` whose requirements are exactly those. The spike's provider cannot do
  this: its `make` returns an `Effect` with no requirements.
- **`Service.provide` takes the tag (S-14).** The tag is a contract or a plain tag; a contract is
  a tag, so one function covers both.
- **A provider has an id (S-13).** The catalog, a pruning message and an error name a provider by
  its id. `InMemoryDatabaseProvider` and `DatabaseProvider` are two implementations of one tag.
- **`eager`, lazy build and pruning carry over.**
- **A host feature keeps its own list for now.** A provider names the features its host must
  have, as the spike's `needs` does, and a provider whose feature is absent stays inactive with
  the feature given as the reason. Whether a feature later becomes an ambient tag in `requires`
  is open.

### How the stack treats a contract

Two rules hold all the behaviour that a layer stack does not have today.

1. **A provided contract is served.** The stack registers the contract's derived RPC group on its
   router. A provided plain tag is not served. The 18 rpc registration specs in client-services
   disappear.
2. **A required contract may come from another host.** When no local provider has it, the stack
   asks its linked hosts and binds a client. A required plain tag that no local provider has
   prunes the provider, as today.

### What each host installs

| Host   | Providers                                                              | How `Database` resolves                              |
| ------ | ---------------------------------------------------------------------- | ---------------------------------------------------- |
| Worker | `DataServiceProvider`                                                  | Not asked for there                                  |
| App    | `DatabaseProvider`                                                     | `DataService` binds over the port to the worker      |
| EDGE   | `DatabaseProvider`, and a provider of `DataService` over `DATA_SERVICE` | In memory                                            |
| Test   | `InMemoryDatabaseProvider`                                             | Directly; no contract is involved                    |

### Exactly one tag

A provider provides exactly one tag (S-14). Never none, never several.

- **A side-effect provider provides an empty tag (S-8).** The tag carries no service; it names
  what the provider does. It is `eager`, since nothing asks for it. Client-services has 7 of
  these today, such as `StorageLifecycleSpec` and `MeshReplicatorRegistrationSpec`.

  ```ts
  export class StorageLifecycle extends Context.Service<StorageLifecycle, void>()(
    '@dxos/client-services/StorageLifecycle',
  ) {}
  ```

- **A layer spec that provides several tags is split.** Three do, out of 116 `LayerSpec.make`
  calls outside tests and stories:

  | Spec                                 | Tags                                                                            | How it splits                                                      |
  | ------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
  | `EdgeClientsSpec` (client-services)  | `EdgeConnectionService`, `EdgeHttpClientService`                                | Two providers; each reads the endpoint from `ConfigService`.       |
  | `DevtoolsHostSpec` (client-services) | `DevtoolsHost.Tag`, `DevtoolsHostService`                                       | Two providers; the layer already builds the first from the second. |
  | The ambient spec (process manager)   | `Capability.Service`, `Plugin.Service`, `AtomRegistry`, `ProcessManagerService` | Not a provider; these become the host's ambient services.          |

- **`Service.provideMultiple` is a to-do.** It is added only if a provider turns up that must
  build several tags in one step. Until then it is a comment in the API beside `Service.provide`:

  ```ts
  // TODO(dmaretskyi): Service.provideMultiple([TagA, TagB], { ... }) if one build must yield several tags.
  ```

## To do

Changes to the API that are agreed but not designed in full.

1. **`Service.provideMultiple`.** See "Exactly one tag".
2. **A host feature is a branded type, not a string.** The spike declares `needs` as
   `readonly string[]` and reads a feature with `feature<T>(name: string)`, so a misspelt name
   compiles and the value's type is asserted by the caller. A branded type fixes the first at
   least for now:

   ```ts
   // @dxos/compute/Service
   export type Feature = string & Brand.Brand<'@dxos/compute/Service/Feature'>;
   export const Feature = Brand.nominal<Feature>();

   // Where a feature is declared.
   export const LocalStorage = Service.Feature('localStorage');
   ```

   The brand does not carry the feature's value type. That needs a typed key, which is what an
   ambient tag would give.

## Open

Items 1 to 3 are deferred (dmaretskyi, 2026-11-30): they are not decided, and nothing waits on them.

1. Which hosts install `DatabaseProvider`, and how: a base set of providers per host kind, or a
   contribution from the package that defines the tag.
2. Which provider wins when a host has several providers of one tag.
3. Whether a method's shape carries an error schema. The spike sends every failure as
   `{ message }`.
4. How a handler reads the caller's context (identity, plugin key). Leaning to a yielded
   service, `Service.Caller`, fed from RPC headers, so a provider's methods keep the client's
   signatures. A soft choice (dmaretskyi, 2026-11-30): it is committed when a real handler uses
   it, not before.
5. The `space` and `process` lifecycles on EDGE.
6. The rpc tag change for the 18 client service groups.
7. Whether a host feature becomes an ambient tag in `requires`, replacing the feature list.
