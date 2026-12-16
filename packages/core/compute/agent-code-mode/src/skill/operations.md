# Operations

The skills describe their capabilities as tools; in code mode they are NOT tools. Resolve the
operation by its DXN, which `search` gives along with its input, then invoke it the way any
DXOS code does. An operation whose skill is not enabled yet can be looked up but not called until
`enableSkills` enables the skill:

```js
const Score = yield* Database.resolve('dxn:com.example.operation.score');
const score = yield* Operation.invoke(Score, { title: 'Write the docs' });
```

Resolve each operation once and reuse it inside a loop.

## Input

The `input` listed for each operation is the operation's own schema. Where it takes an object or a
`Ref<typename>`, pass the object you hold (or `Ref.make(obj)`) — never an id or a URI string; fetch
the object first if all you hold is its id.

A skill that spells a reference as a `{"/": "echo:..."}` envelope or a URI string is describing the
tool form. In code, the input `search` gives wins.

## Failures

A failed operation fails the whole program, and it fails as a defect, which `Effect.result` does
not catch. Wrap a call you expect might fail in `Effect.exit` instead:

```js
const exit = yield* Effect.exit(Operation.invoke(Score, { title: 'Write the docs' }));
if (exit._tag === 'Failure') {
  yield* print('failed', String(exit.cause));
} else {
  yield* print('score', exit.value);
}
```

## When not to use one

Most of what an operation does to a single object is a line of `Obj` / `Database` code. Prefer that.

The exception is creating an object whose type lists `skills` (Query types shows them): create it with that skill's
operation. A project made with `Obj.make` has no task set, outline or instructions; the project skill's
`projects-create` makes all of them.

## Services

A service the workspace provides but no operation wraps is reached through the process's service
broker. You need no definition of it: list or search what is there, find the providers of a key,
choose one by what it states about itself (its `metadata`), and call its methods by name with plain JSON.

```js
const services = yield* ServiceBroker.list;
yield* print(services.map((service) => [service.contract ?? service.key, service.id, service.methods, service.metadata]));
```

`list` holds only the workspace's own services. Registries (API directories, MCP servers, actor stores)
are too large to list, so `search` asks them, together with the workspace's own services:

```js
const found = yield* ServiceBroker.search({ text: 'weather forecast', limit: 5 });
yield* print(found.errors);
yield* print(found.services.map((service) => [service.key, service.host, service.methods, service.metadata.title]));
const [weather] = yield* ServiceBroker.query(found.services[0].key);
const client = yield* weather;
const forecast = yield* client.getForecast({ city: 'Victoria', format: 'json' });
```

- `search({ text?, key?, filter?, limit? })` answers `{ services, errors }`. Every word of `text` must
  occur in a listing's key, title or description. `limit` (default 10) holds for each source, so
  each registry answers with its own best matches. A registry that fails is in `errors` with its id,
  and the others still answer.
- A listing's `host` is the registry that holds it, and its key starts with that registry's id.
  Pass the key to `query` to call it.
- A method name is in lowerCamelCase, whatever the registry calls it: an API operation with no id is
  named from its method and path (`GET /forecast.{format}` is `getForecast`), and an MCP tool
  `daily_forecast` is `dailyForecast`. The listing's metadata keeps the registry's own name.

```js
const generators = yield* ServiceBroker.query(
  'org.dxos.service.studio.videoGenerator',
  Filter.props({ pricePerSecond: Filter.lte(0.03) }),
);
const cheapest = generators.toSorted((a, b) => a.metadata.pricePerSecond - b.metadata.pricePerSecond)[0];
const generator = yield* cheapest;
const clip = yield* generator.generate({ prompt: 'A paper boat on a pond', duration: 3 });
```

- `ServiceBroker.query(key, filter?)` takes a contract's key (every provider of it) or one provider's
  own key, and an optional `Filter.props` over the listed metadata. An empty array means none matched.
- `yield*` a found provider once to get its client; each method takes one JSON payload and returns
  JSON. A method that streams its result cannot be called this way.
- A payload the provider rejects, or a failure of the service, fails the call with
  `ServiceCallError`; contain it with `Effect.exit` as above. A service may cost money: read its
  metadata before you call it, and call it once.
- The broker resolves under this conversation's own space and identity. Prefer an operation when one
  does the job, since it checks permissions.
