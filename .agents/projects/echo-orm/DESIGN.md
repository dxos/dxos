# ECHO ORM — design

Status: draft for review, 2026-12-27. Owner: burdon. Nothing here is implemented.

## Intent

ECHO replicates every object of a space to every client and to EDGE. That caps a space at what one
device can hold and sync. Some data never needs replicating: it already lives in a SQL database, it is
too large to copy, or another system owns it.

ECHO ORM lets a space **mount** such a database. A mount maps tables onto ECHO types, rows onto ECHO
objects and foreign keys onto refs. The rows stay in the database. Clients fetch them on demand through
EDGE, hold a bounded cache, and write changes back. Mapped objects appear in the same `space.db` as
replicated ones and answer the same `Query` and `Filter` API.

## Decisions made with the user

| # | Decision |
| - | -------- |
| 1 | **Foreign tables.** A mount maps a pre-existing schema onto ECHO types, ids and refs. ECHO does not own the tables. |
| 2 | **Federation.** A space mounts several sources. Each source is one database of up to about 10 GB. Queries fan out. |
| 3 | **Offline.** Cached rows stay readable and are marked stale. Writes are rejected. A fan-out query returns what is reachable and names the missing sources. |
| 4 | **Writes.** Field-level patch guarded by a row version. A table with no version column is read-only. |
| 5 | **Change notice.** EDGE pushes a notice for writes that pass through it. Writes by outside systems are caught by refetch. |
| 6 | **Placement.** Sources mount into normal spaces. There is no new space kind. |
| 7 | **Access.** Space membership decides. A mapping can mark a type or column read-only. Mounting is an admin action. |
| 8 | **SQL layer.** ECHO's query AST goes over the wire. EDGE compiles it to SQL with our own compiler over `@effect/sql` drivers. No ORM library runs in the request path. |
| 9 | **Types.** One mapping yields either a strict type or a generic runtime type. A mapping may also bind a table to an existing type such as `Person`. |
| 10 | **Untyped queries.** A query that names no type does not reach mounts. Mounts answer queries that name a mapped type or filter by id. Global search does not find mapped rows. |
| 11 | **EDGE state.** Mount definitions and the `hash` id side table live in the space's existing Durable Object. |
| 12 | **Pinned rows.** A row that a replicated object refs is pinned in the row cache, outside the byte budget, under its own cap. |

## Goals

- Query, traverse, edit and subscribe to mapped rows through the existing ECHO API.
- Keep client memory and storage bounded and independent of table size.
- Work with D1 and Durable Object SQLite first, behind an interface other SQL backends can meet.
- Run the whole stack in-process, with no EDGE and no network, for tests.

## Non-goals

- Offline writes, or an outbox.
- CRDT merge, history, branches or versions for mapped objects.
- Transactions that span objects or sources.
- Row-level access rules.
- Evaluating a new query against the local cache alone. A partial cache would give a wrong answer.
- Sharding one logical table across databases.

## Anti-goals

- A mapped object that silently behaves differently from a replicated one. Every difference raises a
  typed error or is visible on the object.
- Raw SQL, table names or credentials reaching the client.
- A code path that copies whole tables into replicated documents.

## Approaches considered

1. **Mounts plug into the existing database (chosen).** `space.db` stays as it is. A mount adds a query
   source, a load backend and a row-backed object core at seams the client already has. Smallest
   change, and code that depends on `DatabaseImpl` keeps working.
2. **Composite database.** `space.db` becomes a wrapper over the Automerge database and a separate
   projected `Database` implementation, as `echo-sqlite` is. Cleaner separation, but `Space.db`, the
   hypergraph and several `instanceof DatabaseImpl` call sites assume the concrete class, so it needs
   a wide refactor first.
3. **Federation on the client.** The client compiles SQL and calls each source through `SqlService`.
   Least EDGE code, but mappings and SQL reach the client, each cross-source hop costs a round trip,
   and EDGE cannot check what it forwards.

Copying rows into replicated documents was dropped because it restores the size limit.

## Architecture

```
client (browser, node)                         EDGE (or in-process in tests)
┌──────────────────────────────┐               ┌─────────────────────────────────────┐
│ space.db (DatabaseImpl)      │               │ Federator                           │
│  ├ Automerge working set     │               │  ├ mount registry (per space)       │
│  └ mount working set (rows)  │   MountService│  ├ planner: route, split, merge     │
│ MountQuerySource ────────────┼──── RPC ──────┼─►├ SQL compiler (AST + mapping)     │
│ MountLoadBackend             │               │  └ SourceAdapter × N                │
│ RowObjectCore (write-back)   │◄── notices ───┤       ├ D1 binding                  │
│ row cache (local SQLite)     │   (WebSocket) │       ├ DO SQLite                   │
└──────────────────────────────┘               │       └ any @effect/sql client      │
                                               └─────────────────────────────────────┘
```

The **federator** is a library in this repo, `@dxos/echo-orm`. It depends on `@effect/sql` and the
query AST, and on nothing from Cloudflare. EDGE (`dxos/edge`) hosts it and supplies adapters. Tests
host it in the same process as the client.

### Seams in the client (verified in the code)

| Seam | Where | Change needed |
| ---- | ----- | ------------- |
| Query source | `RemoteQuerySource`, `echo-client/src/query/remote-query-source.ts`; registered by `registerQuerySourceProvider`, `hypergraph.ts:909` | None to the interface. `QueryResult.Source` gains a `'mount'` kind. |
| On-demand load | `LoadBackend { probe, load }`, `core-db/load-op.ts:55` | `#entityBackend`, `hypergraph.ts:390`, hardcodes one backend per space. It must consult the space's mounts after a local miss. |
| Live object over plain data | `makeDecodedEntityLive`, `echo/src/internal/common/proxy/make-object.ts` | None. |
| Write-back | `feed-object-core.ts` is the template: dirty tracking, coalesced flush, reconcile inbound reads against pending writes | A new `RowObjectCore` that sends a field patch with a version, where the feed core appends a whole object. |
| Row version on a result | `QueryService.RowVersion`, `protocols/src/QueryService.ts:79` | A third variant, `{ kind: 'row', mount, version }`. |

Every provider joins every query, so `MountQuerySource.isServing()` returns false unless the query's
space has a mount and the query names a type that a mount maps, or filters by id. A query with no type
filter does not reach mounts (see "Calls made after review", 4).

`docs/SYNC_QUERIES.md` §3.2 says the query engine revalidates remote entries against the working set.
The mount source must therefore place each returned row in the mount working set before it reports the
entry. The builder must read that section before writing the source.

## Data model

```
Space 1 ──── * Mount 1 ──── * TypeMapping 1 ──── * FieldMapping
               │                 │
               │ source: SourceId│ typename ──► static type, or runtime type from the mapping
               ▼
        Source (EDGE only: binding or secret, dialect)
```

```ts
// Held by EDGE. Never sent to a client.
type Source = {
  id: SourceId;
  dialect: 'sqlite' | 'postgres' | 'mysql';
  connection: D1Binding | DurableObjectStub | SecretRef;
};

// Authoritative on EDGE, set through an admin-only call. A read-only copy is written into the
// space as an ECHO object so clients can resolve types and work offline.
const Mount = Schema.Struct({
  name: Schema.String,
  source: SourceId,
  tag: Schema.Number, // 16 bits, unique within the space; see "Identity".
  types: Schema.Array(TypeMapping),
});

const TypeMapping = Schema.Struct({
  typename: Schema.String, // e.g. 'com.example.crm/Contact' or 'org.dxos.type.person'.
  version: Schema.String, // ECHO type version.
  table: Schema.String,
  id: IdStrategy,
  rowVersion: Schema.optional(Schema.String), // Version column. Absent means read-only.
  writable: Schema.Boolean,
  fields: Schema.Array(FieldMapping),
  extras: Schema.optional(Schema.String), // ECHO field that receives unmapped columns as a record.
});

const FieldMapping = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('column'), field: JsonPath, column: Schema.String, codec: Codec, writable: Schema.Boolean }),
  // A foreign key becomes a ref. `target` names a typename in this or another mount of the space.
  Schema.Struct({ kind: Schema.Literal('ref'), field: JsonPath, columns: Schema.Array(Schema.String), target: Schema.String, writable: Schema.Boolean }),
  // A constant the ECHO type requires and the table lacks.
  Schema.Struct({ kind: Schema.Literal('const'), field: JsonPath, value: Schema.Unknown }),
]);

const IdStrategy = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('column'), column: Schema.String }), // Column already holds an ECHO id.
  Schema.Struct({ kind: Schema.Literal('integer'), column: Schema.String }), // Reversible encoding.
  Schema.Struct({ kind: Schema.Literal('hash'), columns: Schema.Array(Schema.String) }), // Text or composite key.
]);

type Codec = 'string' | 'number' | 'boolean' | 'json' | 'unix-ms' | 'unix-s' | 'iso-date' | 'bytes';
```

A mapping holds identifiers and codecs only, never SQL text. EDGE validates every identifier against
the source's introspected catalog when the mount is set, and quotes it when compiling.

A many-to-many join table maps to an ECHO relation: a `TypeMapping` whose type is a relation and whose
two `ref` fields are its source and target.

### Identity

An ECHO object id must exist before the object is live, and a ref carries only that id. Three
strategies cover the cases. The mapping declares one per table.

| Strategy | Id is | Id to row | Use when |
| -------- | ----- | --------- | -------- |
| `column` | the column value | indexed lookup on that column | the table has, or can add, an ECHO id column |
| `integer` | 16-bit mount tag, 32-bit table tag, 64-bit key, encoded in the 128-bit id | decoded, no lookup | integer primary key |
| `hash` | first 128 bits of SHA-256 over mount, table and key | side table on EDGE, filled as rows are first returned | text or composite key |

Each object also carries a foreign key in its ECHO meta (`{ source: <mount name>/<table>, id: <key> }`),
which ECHO already supports (`echo-protocol/src/foreign-key.ts`).

Two consequences the builder must keep:

- A synthesized id has no meaningful timestamp. Code that sorts by id to get creation order is wrong
  for mapped objects.
- The `hash` side table grows with rows seen, not with table size. It costs one batched
  insert-or-ignore per query page.

### Types

When a row arrives, the client resolves its typename:

1. **A static type is registered.** The row becomes a strict typed object. EDGE checks the mapping
   against the type's JSON schema when the mount is set: every required field is mapped, and each codec
   fits the field's type.
2. **No static type is registered.** The client builds a runtime type from the mapping with
   `Type.makeObjectFromJsonSchema` and registers it. Tables and forms can render it. A row whose type
   cannot be resolved would stay a plain snapshot, so this step is not optional.

Two tools produce mappings and types. Neither runs in the request path.

- `introspect` reads a source's catalog and drafts a `Mount`: one generic type per table, `integer` or
  `hash` ids by key type, a `ref` per foreign key.
- `codegen` reads a `Mount` and emits Effect Schema source for a plugin to commit.

Binding to an existing type means a type can be both replicated and mapped, from several sources. So
`Filter.type(Person)` runs locally and fans out to every mount that maps `Person`. The typename does
not route to one database.

## Protocol

One RPC service, `MountService`, carried on the transports EDGE already serves.

```ts
interface MountService {
  query(req: { spaceId; query: QueryAST.Query; cursor?: Cursor; limit: number }): {
    rows: EchoJson[]; // Mapped on EDGE: id, @type, @meta.keys, fields. Refs as echo: URIs.
    versions: RowVersion[];
    next?: Cursor;
    sources: { mount: string; state: 'ok' | 'failed' | 'timeout'; truncated: boolean; sqlMs: number }[];
  };
  get(req: { spaceId; ids: ObjectId[] }): { rows: EchoJson[]; versions: RowVersion[]; missing: ObjectId[] };
  create(req: { spaceId; mount; typename; fields }): { row: EchoJson; version: RowVersion };
  patch(req: { spaceId; id; version: RowVersion; set: Record<JsonPath, unknown> }):
    | { ok: true; version: RowVersion }
    | { ok: false; reason: 'conflict'; row: EchoJson; version: RowVersion }
    | { ok: false; reason: 'read-only' | 'constraint' | 'gone'; message: string };
  remove(req: { spaceId; id; version: RowVersion }): { ok: boolean; reason?: string };
  watch(req: { spaceId }): Stream<{ mount: string; typename: string; ids: ObjectId[] }>;
  describe(req: { spaceId }): { mounts: Mount[]; hash: string }; // The authoritative mappings.
}
```

EDGE maps rows to ECHO JSON, so the client needs no mapping logic beyond type resolution.

## Read path

1. `db.query(q)` reaches the query engine. The Automerge sources answer as today.
2. `MountQuerySource` sends `q` to `MountService.query` if a mount serves it.
3. The federator plans the query:
   - **Route.** Pick the mounts that map the query's types. A query that names no type is not sent.
   - **Push down.** Compile filters, order and limit on mapped columns to one SQL statement per mount.
     A predicate on an unmapped field, or one a dialect cannot express, makes that mount's answer
     `truncated`, or is applied after the fetch when the page is small. The compiler states which.
   - **Traverse.** A ref hop within one source is a SQL join. A hop across sources is a batched key
     lookup: collect the keys from the first result and send one statement to the second source.
   - **Merge.** Merge-sort the per-source pages by the query's order and cut to the limit.
4. The client places rows in the mount working set as live objects and reports entries.
5. The engine merges mount entries with Automerge entries and emits one result.

Paging uses keyset cursors, one position per source. Offset paging across sources would cost the whole
offset from each source.

A mount query with no limit gets a default limit of 500 and reports `truncated`. The existing
`isTruncated()` on the source surfaces it.

A ref to a row not yet loaded resolves through `MountLoadBackend.load`, which batches ids arriving in
the same tick into one `get`. `getObjectById` is synchronous and returns only rows already loaded.

## Write path

**Update.** `Obj.update` marks the fields dirty on the `RowObjectCore`. The core coalesces changes and
sends one `patch` with the version it read. EDGE runs:

```sql
UPDATE "contacts" SET "full_name" = ?, "version" = "version" + 1
WHERE "contact_id" = ? AND "version" = ?
```

Zero rows changed means a conflict or a missing row. EDGE returns the current row. The core applies it,
discards the local change, and raises a typed `WriteConflictError` on the object's write state.

An integer version column is preferred. A timestamp column works, but two writes within its resolution
can both pass the check. The mapping validator warns on a timestamp with less than millisecond
resolution.

**Create.** `db.add(obj)` always creates a replicated object, because a type can be both replicated and
mapped. A row is created with an explicit call that returns once the database has assigned the key:

```ts
const contact = yield* Mount.create(db, 'crm', Contact, { name: 'Ada' }); // Effect<Contact, WriteError>
```

**Delete.** `db.remove(obj)` on a mapped object sends `remove` with the version.

**Unsupported.** History, branches, versions and migrations on a mapped object raise
`UnsupportedOperationError`, as `echo-sqlite` does for the same calls.

**Write state.** Each mapped object exposes `{ backing: 'row', mount, state: 'clean' | 'dirty' |
'flushing' | 'conflict' | 'rejected', stale: boolean }`. `db.flush()` waits for pending patches.

## Change notice

- After a successful write, EDGE emits `{ mount, typename, ids }` on `watch`. Clients refetch those
  ids if loaded, and re-run live queries that name the typename.
- For outside writers, a live query re-runs on focus, on reconnect and on an interval. The default
  interval is 60 s and the mount can set it.
- EDGE holds a short-lived result cache keyed by query and cursor (default 5 s), so many clients
  polling the same query cost one database read per period.

## Cache

| Tier | Holds | Bound |
| ---- | ----- | ----- |
| Working set | live objects, held weakly, as the Automerge side does | what the UI retains |
| Row cache | row JSON, version and fetch time in the client's SQLite | byte budget per space, default 200 MB, least recently used evicted |
| Pinned rows | rows that a replicated object refs, in the same table as the row cache | row count per space, default 10,000 |
| Result cache | for each query seen, the ordered ids and cursor | entry count, default 500 |

Online, the cache gives an instant first paint: the cached result shows at once, marked stale, and is
replaced when the network answers. Offline, a query seen before answers from the result cache, and a
ref resolves from the row cache. A query not seen before returns empty and reports its sources as
unreachable.

A pinned row does not count against the byte budget and is not evicted, so a ref from a note to a
mapped row still resolves offline. The client pins a row when it loads a replicated object whose ref
points at a mount, and unpins it when the last such ref goes. The pin count per row is a column in the
row cache. Past the cap, the least recently used pinned rows become evictable like any other row. A
pinned row is refetched on the same schedule as a cached one.

The row cache is new tables in the client's existing SQLite, added by a migration as
`.agents/projects/sql-migrations/DESIGN.md` describes.

## Access

EDGE checks space membership on every `MountService` call with the credential it already verifies.
Readers may call `query`, `get` and `watch`. Writers may also call `create`, `patch` and `remove`
where the mapping allows. Only a space admin may set or remove a mount. Source credentials stay in
EDGE bindings and secrets.

## Backends

```ts
interface SourceAdapter {
  readonly dialect: Dialect;
  readonly limits: { maxParams: number; maxStatementBytes: number; maxRowBytes: number };
  introspect(): Effect<Catalog, SourceError>;
  execute(statement: CompiledStatement): Effect<Row[], SourceError>;
  batch(statements: CompiledStatement[]): Effect<Row[][], SourceError>; // Atomic within one source.
}
```

| Backend | Adapter | Notes |
| ------- | ------- | ----- |
| Tests, node | `@effect/sql-sqlite-node` or `layerMemory` | In the catalog today. |
| DO SQLite | `@effect/sql-sqlite-do` | In the catalog. Must use `layer({ storage })` for transactions. The federator reaches a source DO through a stub, so the adapter runs inside that DO. |
| D1 | `@effect/sql-d1` | Not in the catalog. Version 4.1.5 on npm matches the pinned `effect` 4.1.5. It needs a newer `@cloudflare/workers-types` than the catalog pins, so adding it means bumping that entry. |
| Postgres, MySQL | `@effect/sql-pg`, `@effect/sql-mysql2` | Not in the first build. The dialect switch in the compiler is designed for them. |

The compiler is new code. It shares the AST and the plan types with the host compiler
(`echo-host/src/query/sql/compile.ts`), but that compiler targets ECHO's own index tables and cannot
be reused as it is. Whether to share a lower layer with it is the builder's call.

## Performance

Figures marked (m) are measured in this repo. Figures marked (p) are Cloudflare platform limits, checked
against the D1, Durable Objects and Workers limits pages on 2026-12-27. The rest are estimates.

### Where the time goes

| Step | Cost |
| ---- | ---- |
| Client to EDGE round trip | 20 to 100 ms. This is the floor for any uncached read. |
| Compile AST to SQL | under 1 ms |
| Indexed SQL on DO SQLite, called from inside the DO | tens of microseconds per statement |
| Indexed SQL on D1 from a Worker | about 1 ms of SQL time plus a few ms to reach the database |
| Typed query, limit 10, local SQLite, 10k objects | 0.44 ms (m, `echo-sqlite/BENCHMARKS.md`) |
| Property filter with no index, 10k objects | 10.1 ms (m). Scales linearly: about 10 s at 10 M rows. |
| Map 500 rows to ECHO JSON | about 1 ms |

So a single-source indexed query costs one round trip plus a few ms. A fan-out to k sources runs in
parallel and costs one round trip plus the slowest source. A cross-source hop adds one more database
call on EDGE, not another client round trip.

The dominant risk is a filter or order on a column with no index. The federator cannot add indexes to
a foreign database. It runs `EXPLAIN QUERY PLAN` when a mount is set and on first use of each query
shape, and reports a full scan in the source state. A per-statement timeout (default 5 s) bounds the
damage.

### Limits

| Limit | Value | Effect on the design |
| ----- | ----- | -------------------- |
| Database size, D1 and DO SQLite | 10 GB on paid plans; D1 is 500 MB on the free plan (p) | One source is one database. Larger data means more mounts. |
| Bound parameters per statement, D1 and DO SQLite | 100; a statement is at most 100 KB (p) | Key lookups pass one JSON array parameter and use `json_each`, so batch size is bounded by statement size, not parameter count. |
| Row or value size | 2 MB on D1, 8 MB on DO SQLite (p) | Larger columns are not mapped. Use a blob ref. |
| D1 concurrency | one writer, queries run one at a time per database (p) | Throughput is about 1 / mean query time. At 1 ms that is near 1,000 queries a second per source; one 1 s scan stalls the source for 1 s. |
| Worker subrequests per invocation | 10,000 by default on paid plans, 50 on free (p) | A query plan is capped at 50 database calls. |
| D1 result size and query time | 50 MB and 30 s per query (p) | The page cap below and the 5 s statement timeout sit well inside both. |
| Worker memory | 128 MB (p) | A page is capped at 1,000 rows or 4 MB of JSON, whichever is first. |
| Live object heap | about 9 KB each (m, `echo-sqlite`) | 10,000 loaded rows is about 90 MB. The working set holds objects weakly and the UI must page. |
| Cross-source hop | batch of at most 1,000 keys, depth at most 3 | Wider or deeper traversals report `truncated`. |
| Sources per query | 16 | More mounts than this on one type is refused when the mount is set. |

### What does not scale

- **Unbounded type queries.** `Filter.type(Contact)` over 10 M rows returns the first page only. Code
  that expects every object of a type must page or aggregate.
- **Cross-source order with a deep page.** Each source returns a full page per request. Keyset cursors
  keep the cost flat per page, but k sources still cost k pages.
- **Joins between a mapped type and replicated objects on the server.** EDGE does not join against
  Automerge documents. A query from notes to contacts runs the note half locally and fetches contacts
  by id: one extra round trip, batched.
- **Full-text search.** Only where the source has an FTS table and the mapping names it. Otherwise a
  text predicate is a scan and is refused above a row-count threshold.
- **Polling.** With q distinct live queries per space and a 60 s interval, a source sees q / 60 reads
  a second however many clients are connected, because of the EDGE result cache. D1 bills by rows
  read, so a polled full scan is a cost problem before it is a latency problem.
- **Write throughput.** One patch is one statement. Bulk edits of thousands of rows are slow by design
  and belong in the source system.

## Testing without EDGE

The federator has no Cloudflare dependency, so the full stack runs in one process.

1. **Fixture.** A foreign schema that looks nothing like ECHO: two SQLite databases, `crm`
   (`contacts`, `organizations`, a join table, integer keys, `version` columns) and `sales` (`orders`
   with a text key and a `contact_id` that crosses sources, one table with no version column). A
   generator fills them to a chosen row count.
2. **Federator tests.** `layerMemory` adapters over the fixture. They cover routing, push-down,
   cross-source hops, merge order, cursors, limits, every `patch` outcome and mapping validation.
3. **Differential tests.** Load the same data as replicated ECHO objects in an `EchoTestBuilder` peer
   and as a mount. Run each query in a corpus against both and require equal result sets. This is the
   pattern of `compile/differential.test.ts` and the `echo-sqlite` parity suites.
4. **Client tests.** `EchoTestBuilder` with `MountService` served in-process, as `makeInProcessClient`
   serves the host today. A fault-injecting transport adds latency, drops a source, and forces
   conflicts. They cover live queries, ref loading, write state, notices, the stale flag and offline.
5. **Adapter contract.** One suite every `SourceAdapter` must pass. It runs against node SQLite in
   every CI run. D1 and DO SQLite run under workerd in the opt-in `*.workerd.test.ts` project. That
   pool failed to start for `echo-sqlite` (`echo-cloudflare-demo/TASKS.md`, risk 10), so this tier
   may land late.
6. **Performance.** A `pnpm perf` scenario over a 1 M row file-backed fixture, with the transport
   delay set explicitly. Numbers quoted for this project come from that, not from one-off timings.

## Packages

| Package | Contents |
| ------- | -------- |
| `@dxos/echo-orm` (new, private) | `Mount` schema, mapping validation, SQL compiler, federator, `SourceAdapter`, `MountService` definition, introspect and codegen, fixture and testing exports |
| `@dxos/echo-client` | `MountQuerySource`, `MountLoadBackend`, `RowObjectCore`, the load-backend routing change |
| `@dxos/protocols` | `RowVersion` row variant, `MountService` wire types |
| `@dxos/client-services` | row and result cache tables |
| `dxos/edge` (other repo) | hosts the federator, D1 and DO adapters, auth, mount admin calls, notices over the WebSocket |

Develop across the two repos with `pnpm link-packages` from the edge checkout.

## Phases

1. **Read-only federator.** Package, mapping, compiler, sqlite adapter, fixture, federator and
   differential tests. No client change.
2. **Client read path.** Query source, load backend, runtime types, in-process `MountService`. Mapped
   rows show in `useQuery` in a story.
3. **Writes.** `RowObjectCore`, `patch`, `create`, `remove`, write state, notices.
4. **Cache and offline.** Row and result cache, stale flag, partial fan-out results.
5. **Typed objects.** Static type validation, binding to existing types, `introspect`, `codegen`.
6. **EDGE.** Host in `dxos/edge`, D1 and DO adapters, admin calls, workerd contract tests.
7. **Performance.** The perf scenario, scan detection, limits enforced and reported.

## Calls made after review

A reviewer read this document as a builder would. These are the answers. Each is the author's call,
not a decision the user made, and can be overturned.

1. **Finding the mount for a bare id.** `integer` ids decode. `hash` ids use the side table. `column`
   ids probe only the tables that use the `column` strategy, by indexed lookup, in one batched call.
   The mount backend runs only when the space has a mount and the local load has reported
   `unavailable` at the network ceiling, so a replicated object that is merely slow to sync costs one
   extra batched `get`.
2. **Which process calls EDGE.** The services worker does, as it does for `QueryService`. The client
   reaches `MountService` over the existing client-to-worker RPC. The row and result caches sit in the
   worker beside the service proxy. In tests the federator is served from the same in-process host.
3. **Paging.** No new public API. A caller asks for more by raising `limit`. The mount source keeps a
   keyset cursor per query shape, ignoring the limit, and fetches only the rows past it. `skip` is
   honoured up to 10,000 rows and reports `truncated` beyond that.
4. **Queries with no type filter.** They do not reach mounts. Composer issues many untyped queries, and
   each would cost a round trip and one statement per mapped table. The user confirmed this as
   decision 10.
5. **The copy of the mount in the space.** The admin's client writes it after the admin call succeeds.
   Clients treat it as a cache. Every `MountService` response carries the hash of the authoritative
   mappings, and a client that sees a different hash calls `describe` and uses that.
6. **SQLite in the browser.** `@dxos/echo-orm` has no node-only imports. The wasm adapter
   (`@effect/sql-sqlite-wasm`, in the catalog) and a browser-safe fixture generator are phase 1 work,
   so the phase 2 story runs with no server.
7. **Writing a ref.** A `ref` field is writable when its mapping says so and the target is in the same
   source. The client sends the target's id, and EDGE resolves it to the key by the target's id
   strategy. A ref whose target is in another source is read-only.

## Spike findings

A throwaway spike, `packages/stories/stories-orm`, built on 2026-12-27. It generates a foreign SQLite
database in the page, maps `companies` and `employees` onto the existing `Organization` and `Person`
types, compiles ECHO queries to SQL, and browses the result in a master-detail story. It does not go
through `space.db`, and it has no writes, cache, EDGE or D1.

- **The mapping needs two more field kinds.** `concat` (two name columns into `fullName`) and `enum`
  (an integer code into a string literal) were both needed for the first realistic table. Both push
  down to SQL. `concat` is read-only. Add them to `FieldMapping`.
- **A nested path is enough for simple arrays.** One `email` column maps to `emails.0.value`.
- **A filter by id alone carries no type.** `Query.select(Filter.id(id)).referencedBy(Person)` failed
  until the compiler could find the table from the id. This confirms review call 1.
- **`EntityId.deterministic` already implements the `hash` id strategy.**
- **`Obj.make` with an explicit id yields a strict typed live object** from a row, with the foreign key
  in its meta. No ECHO database is needed to construct one.
- **Measured in the browser, wasm SQLite in memory** (one run each, so indicative only): 550,000 rows
  generated in 2.7 s. First page of 50 organizations ordered by name: 0.3 ms SQL. People of one
  organization through the ref: 2.6 ms SQL, by index. Substring search over 10,000 organizations:
  15 ms SQL, a walk of the whole index. Mapping 50 rows to objects: under 4 ms.
- **Memory followed rows seen, not table size.** 58 live objects after browsing a 550,000 row database.
- **React Compiler memoized a function call that read a mutable count**, so the count went stale. State
  a component shows must arrive as a value in the query result.

## Second spike: reads through `space.db`

Built on 2026-12-27 in the same package (`src/orm/mount.ts`, `mount.test.ts`, the `Mounted` story). It
mounts the projection into a real ECHO database: an `EchoTestBuilder` database in the node test, and a
client space in the story.

- **The query seam holds with no client change.** A `RemoteQuerySource` registered with
  `registerQuerySourceProvider` puts mapped rows into `db.query` results. The engine trusts an entry
  whose object is not bound to a database, so the row objects pass through as they are.
- **One ordered, limited query merges both kinds.** `db.query` for organizations ordered by name with
  a limit returned the replicated organization first and mapped rows after it, in one result. One-shot
  `run()` and a live subscription both work.
- **The load seam needs one new hook.** `Hypergraph` routes an id to a private per-space backend, so a
  mount cannot resolve a ref. The spike adds `registerFallbackLoadBackend(spaceId, backend)`, asked only
  after the space's own database and feeds settle `unavailable`. With it, a ref from a replicated
  `Person` to a mapped `Organization` loads the row, and the row is not copied into the space.
- **`Ref.make(row)` is a trap.** A ref built from the row object would add the row to the space as a
  replicated object when its holder is added. A ref to a mapped row must carry only the id. The real
  build needs `Ref.make` to do this for a mounted object.
- **Reverse traversal does not cross the boundary yet.** In the story, the people of a mapped
  organization are answered by the mount alone: 12 rows. A replicated `Person` that refs the same
  organization was not in the result. The cause is not confirmed. The likely one is that the local
  engine starts `referencedBy` from an id it does not hold.
- **A mount source with unseen ids cannot serve them.** The spike finds a row from an id only after a
  query has returned it. This is the `hash` id side table of review call 1, and it is needed before
  refs survive a reload.
- **Not covered.** Row objects are still plain `Obj.make` objects, not database-bound cores: no
  `Obj.getDatabase`, no writes, no change notice. Two mounts in one space, and the cache, are untested.

## Open questions

1. How does the UI show a mapped object's write state and stale flag? This design defines the state
   and leaves the presentation to a later project.
2. Mount queries share the space Durable Object's single thread with sync (decision 11). At what query
   load does that slow sync? Measure in phase 6.
