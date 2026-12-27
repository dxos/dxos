# ECHO ORM — design notes

The design is specified in [SPEC.mdl](./SPEC.mdl): types, services, storage, requirements, scenarios and
the attributed decisions. This file holds what a spec does not: the approaches that were weighed, how
the design meets today's code, cost estimates and platform limits, what the spikes found, and the
build order. Where the two disagree, the spec is right.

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
│ MountQuerySource ────────────┼──── RPC ──────┼─►├ no SQL: adapters compile         │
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
filter does not reach mounts (SPEC.mdl F-4.2).

`docs/SYNC_QUERIES.md` §3.2 says the query engine revalidates remote entries against the working set.
The mount source must therefore place each returned row in the mount working set before it reports the
entry. The builder must read that section before writing the source.

## Backends

The `SourceAdapter` interface is in the spec. What each backend needs today:

| Backend | Adapter | Notes |
| ------- | ------- | ----- |
| Tests, node | `@effect/sql-sqlite-node` or `layerMemory` | In the catalog today. |
| DO SQLite | `@effect/sql-sqlite-do` | In the catalog. Must use `layer({ storage })` for transactions. The federator reaches a source DO through a stub, so the adapter runs inside that DO. |
| D1 | `@effect/sql-d1` | Not in the catalog. Version 4.1.5 on npm matches the pinned `effect` 4.1.5. It needs a newer `@cloudflare/workers-types` than the catalog pins, so adding it means bumping that entry. |
| Postgres, MySQL | `@effect/sql-pg`, `@effect/sql-mysql2` | Not in the first build. The dialect switch in the compiler is designed for them. |

The compiler is new code. It shares the AST and the plan types with the host compiler
(`echo-host/src/query/sql/compile.ts`), but that compiler targets ECHO's own index tables and cannot
be reused as it is. Whether to share a lower layer with it is the builder's call.

## Test tiers

The federator has no Cloudflare dependency, so the full stack runs in one process.

1. **Fixture.** A foreign schema that looks nothing like ECHO: two SQLite databases, `crm`
   (`contacts`, `organizations`, a join table, integer keys, `version` columns) and `sales` (`orders`
   with a text key and a `contact_id` that crosses sources, one table with no version column). A
   generator fills them to a chosen row count.
2. **Federator tests.** `layerMemory` adapters over the fixture. They cover routing, push-down,
   cross-source hops, merge order, cursors, limits, every `mutate` outcome and mapping validation.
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
3. **Writes.** `RowObjectCore`, `mutate`, write state, notices.
4. **Cache and offline.** Row and result cache, stale flag, partial fan-out results.
5. **Typed objects.** Static type validation, binding to existing types, `introspect`, `codegen`.
6. **EDGE.** Host in `dxos/edge`, D1 and DO adapters, admin calls, workerd contract tests.
7. **Performance.** The perf scenario, scan detection, limits enforced and reported.

## Spike findings

A throwaway spike, `packages/stories/stories-orm`, built on 2026-12-27. It generates a foreign SQLite
database in the page, maps `companies` and `employees` onto the existing `Organization` and `Person`
types, compiles ECHO queries to SQL, and browses the result in a master-detail story. It does not go
through `space.db`, and it has no writes, cache, EDGE or D1.

- **The mapping needs two more field kinds.** `concat` (two name columns into `fullName`) and `enum`
  (an integer code into a string literal) were both needed for the first realistic table. Both push
  down to SQL. `concat` is read-only. They are in the spec's `FieldMapping`.
- **A nested path is enough for simple arrays.** One `email` column maps to `emails.0.value`.
- **A filter by id alone carries no type.** `Query.select(Filter.id(id)).referencedBy(Person)` failed
  until the compiler could find the table from the id. This is SPEC.mdl F-5.4.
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
  query has returned it. This is the `mountIds` table of the spec, and it is needed before
  refs survive a reload.
- **Not covered.** Row objects are still plain `Obj.make` objects, not database-bound cores: no
  `Obj.getDatabase`, no writes, no change notice. Two mounts in one space, and the cache, are untested.

## Third spike: annotations, paging and a keyboard list

The `Mounted` story now stars and labels mapped rows, pages both lists, and shows organizations in a
`Listbox` that the arrow keys move through and people as masonry cards. Fixture names come from
`@dxos/random`, which gained `helpers.unique` and `person.lastName`: its company names have 98 distinct
values, so 10,000 unique ones are composed from two last names and a suffix.

- **Tags need no new code.** `Tagging.set(row, tagUri, { index })` works on a mapped row unchanged, because
  the index path only reads the object's id. A test confirms the row is still not an object of the space.
- **Offset paging miscounts over a merged result.** `skip` and `limit` reach the mount, but the replicated
  organization is added on top: the first page held 51 objects for a limit of 50. The spike pages by page
  number to stay correct; the spec's `Mounts.page` cursor (F-4.7) is the real answer.
- **Not built:** the keyset cursor, a filter for starred rows (F-13.4), and cleanup of tags on rows that
  have gone (F-13.5).
- **Later additions.** The organization list is windowed (`Listbox` with `virtual='measured'`) and fetches the
  next page when its last row, a loading indicator, mounts. A third column lists the space's types with
  rows in the source, rows that are live objects, and replicated objects; with 350 organizations loaded,
  357 of 110,000 rows were objects.
