# ECHO ORM phase 1: read-only federator — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new package, `@dxos/echo-orm`, that answers an ECHO query AST from one or more foreign SQLite
databases and returns ECHO JSON rows, with no change to the ECHO client.

**Architecture:** A `Mount` is plain data that maps foreign tables onto ECHO types. A `SourceAdapter` owns one
database and compiles the query AST to that engine's SQL. The `Federator` routes a query to every mount that
maps its type, merge-sorts the answers, and pages with one keyset position per source. Nothing here imports
Cloudflare or the ECHO client; tests run it in process over in-memory SQLite.

**Tech stack:** TypeScript, Effect 4 (`effect/sql/SqlClient`, `Schema`), `@dxos/echo` (query AST, `Obj`),
`@dxos/keys` (`EntityId`, `EID`), `@dxos/sql-sqlite` (`layerMemory`, tests only), vitest.

**Spec:** `.agents/projects/echo-orm/SPEC.mdl` (id `org.dxos.echo-orm`). Notes on today's code are in
`.agents/projects/echo-orm/DESIGN.md`. The spike this replaces is `packages/stories/stories-orm/src/orm/`; read
`compiler.ts` there before Task 5, and leave the spike as it is.

## Scope

In: `Mount` schema and validation [F-1.2, F-2.1], the three id strategies [F-3], row to ECHO JSON [F-3.4], the
SQLite adapter [F-10.1, F-10.2], the fixture [F-11.2], routing, merge and keyset paging [F-4.3, F-4.5, F-4.6,
F-4.8, F-4.10], id routing [F-5.4], a failed source [F-8.6], key batches [F-9.5], page size [F-9.1, rows only],
the differential suite [T-8] and the adapter contract suite [T-9, read half].

Out, with the phase that owns it: the client (`MountQuerySource`, load backend, runtime types) and the
`MountService` contract — phase 2. `mutate`, `RowVersionStrategy: system`, `WriteState` — phase 3. Caches —
phase 4. Static type checks, `introspect` to a draft `Mount`, `codegen`, join table to relation [F-2.5] — phase 5.
D1 and Durable Object adapters — phase 6. Scan detection, timeouts, the 4 MB page cap, refusing text scans
[F-9.2, F-9.3, F-9.6] — phase 7. `Mount.annotations` [F-13.1] arrives with the ECHO `Mount` object in phase 2.

## Global constraints

- Package: `packages/core/echo/echo-orm`, name `@dxos/echo-orm`, `"private": true`, `"slice": "runtime-shared"`.
- In-repo dependencies use `workspace:*`; external ones `catalog:`. Add with
  `pnpm add --filter "@dxos/echo-orm" --save-catalog "<package>"`.
- No dependency on `@dxos/echo-client` outside `devDependencies`, and none on any Cloudflare package.
- The mapping carries identifiers and codecs only, never SQL text [F-2.1]. The federator holds no SQL [F-10.1].
- Every identifier that reaches SQL is quoted with `"` and embedded `"` doubled. Every value is a parameter.
- Effect over Promise. Relative imports carry `.ts`. Named exports. No casts (`as any`, `!`) to satisfy the type-checker.
- The package exports namespaces: `Mount`, `RowId`, `Row`, `SourceAdapter`, `SqliteAdapter`, `MountIdStore`, `Federator`.
- Limits, verbatim from the spec: default limit `500` [F-4.8]; page cap `1,000` rows [F-9.1]; `skip` honoured to
  `10,000` rows [F-4.10].
- After each task: `moon run echo-orm:test`, then `npx tsc --noEmit -p tsconfig.json` in the package (vitest
  does not typecheck), then `pnpm format`, then commit with message `echo-orm: <what>`.

## Review focus

Inputs the spec implies and a user will hit. Each has a test in the task named.

1. **Sort keys that are not ASCII.** Names such as `Šimić` and `Zhang` must merge in the same order each source
   returned them, or a page boundary drops or repeats rows. Task 9.
2. **`NULL` in a sort key.** Rows whose order column is null must each appear on exactly one page. Task 6.
3. **`%`, `_` and `'` in search text, and `"` in a table or column name.** A text search for `50%` matches the
   literal text; a quoted identifier cannot end the statement. Task 5.
4. **A cursor used with a different query.** It is refused with a typed error, not answered from the wrong
   position. Task 9.
5. **Integer keys near the edges.** Key `-1` and key `9007199254740993` (above `Number.MAX_SAFE_INTEGER`) keep
   their exact value from row to id and back. Tasks 2 and 7.

## File structure

```
packages/core/echo/echo-orm/
  package.json  moon.yml  tsconfig.json  vite.config.ts  README.md
  src/
    index.ts                 namespace exports
    Mount.ts                 Mount, TypeMapping, FieldMapping, IdStrategy, RowVersionStrategy, Codec; validate
    RowId.ts                 row key <-> EntityId, for column | integer | hash
    Row.ts                   one SQL row + its mapping -> ECHO JSON and RowVersion
    SourceAdapter.ts         the adapter interface, SourceState, Catalog, errors
    MountIdStore.ts          id -> row key for hash ids (the mountIds table)
    Federator.ts             routing, cross-source hop, merge, cursor
    sqlite/compile.ts        query AST + mapping -> one SQLite statement
    sqlite/SqliteAdapter.ts  SourceAdapter over an Effect SqlClient
    testing/fixture.ts       the crm and sales databases and their generator
    testing/mounts.ts        crmMount, salesMount, the Order and Product types
    testing/contract.ts      adapterContract(name, makeAdapter): the suite every adapter passes
    testing/index.ts
```

Tests sit beside their module as `<Module>.test.ts`; `src/differential.test.ts` holds T-8.

---

### Task 1: Package and the `Mount` schema

**Files:** create the package files above (copy `package.json`, `moon.yml`, `tsconfig.json`, `vite.config.ts` from
`packages/core/echo/echo-sqlite` and cut them to entries `index` and `testing`, node tests only, tags
`ts-vite-build` and `ts-test`); `src/Mount.ts`, `src/Mount.test.ts`, `src/index.ts`. Run `pnpm install`, which
writes the tsconfig references.

**Produces:**

```ts
// Mount.ts — every type is an Effect Schema with the same name as its type.
export const Codec = Schema.Literals(['string', 'number', 'boolean', 'json', 'unix-ms', 'unix-s', 'iso-date', 'bytes']);
export type IdStrategy = { kind: 'column' | 'integer' | 'hash'; columns: readonly string[] };
export type RowVersionStrategy = { kind: 'column'; column: string } | { kind: 'system' };
export type FieldMapping =
  | { kind: 'column'; field: string; column: string; codec?: Codec; writable?: boolean }
  | { kind: 'concat'; field: string; columns: readonly string[]; separator: string }
  | { kind: 'enum'; field: string; column: string; values: readonly string[]; writable?: boolean }
  | { kind: 'ref'; field: string; columns: readonly string[]; target: string; writable?: boolean }
  | { kind: 'const'; field: string; value: unknown };
export type TypeMapping = {
  typename: string; version: string; table: string; id: IdStrategy;
  rowVersion?: RowVersionStrategy; writable: boolean; fields: readonly FieldMapping[]; extras?: string;
};
export type Mount = { name: string; source: string; tag: number; refetchSeconds?: number; types: readonly TypeMapping[] };

export type Catalog = { tables: readonly { name: string; columns: readonly { name: string; type: string; primaryKey: boolean }[] }[] };
export type Issue = { severity: 'error' | 'warning'; path: string; message: string };
/** `typenames` are those every mount of the space maps, so a ref to another mount resolves. */
export const validate: (mount: Mount, catalog: Catalog, options?: { typenames?: readonly string[] }) => Issue[];
export const findType: (mount: Mount, typename: string) => TypeMapping | undefined;
```

`field` is a JSON path with `.` separators (`emails.0.value`). `enum.values[n]` is the literal for code `n`.
`ref.columns` has one entry in phase 1; `validate` reports more as an error.

- [ ] **Step 1: Write the failing tests** in `Mount.test.ts`, with a two-table catalog literal:

```ts
test('a valid mount has no issues', () => expect(Mount.validate(mount, catalog)).toEqual([]));
test('names the table the source lacks', () =>
  expect(Mount.validate(withTable('nope'), catalog)).toEqual([
    { severity: 'error', path: 'types.0.table', message: 'Table not in source: nope' },
  ]));
test('names the column the source lacks', () => /* path 'types.0.fields.1.column', 'Column not in source: contacts.nope' */);
test('rejects a tag outside 16 bits', () => /* tag 65536 -> path 'tag', 'Tag must be an integer from 0 to 65535' */);
test('rejects a ref whose target no mount maps', () => /* path 'types.0.fields.4.target', 'Type is not mapped: x.y' */);
test('rejects two fields with one path', () => /* 'Field is mapped twice: name' */);
test('rejects an id column that is not in the table', () => /* path 'types.0.id.columns.0' */);
test('rejects writable without a rowVersion', () => /* 'A writable type needs a rowVersion' [F-6.5] */);
test('the schema round-trips through JSON', () =>
  expect(Schema.decodeUnknownSync(Mount.Mount)(JSON.parse(JSON.stringify(mount)))).toEqual(mount));
```

- [ ] **Step 2: Run** `moon run echo-orm:test -- src/Mount.test.ts`. Expected: fails, `Mount.validate` undefined.
- [ ] **Step 3: Implement `Mount.ts`.** `validate` collects every issue and never throws.
- [ ] **Step 4: Run the test again.** Expected: 9 passed. Run `pnpm check-slices`. Expected: `OK`.
- [ ] **Step 5: Commit.** Include `pnpm-lock.yaml`.

### Task 2: Row ids

**Files:** `src/RowId.ts`, `src/RowId.test.ts`.

**Consumes:** `Mount.Mount`, `Mount.TypeMapping`. **Produces:**

```ts
export type RowKey = readonly (string | bigint)[]; // one value per id column; an integer column is a bigint
export type Decoded = { mount: Mount.Mount; mapping: Mount.TypeMapping; key: RowKey };
export const tableTag: (table: string) => number; // FNV-1a, 32 bits, over the UTF-16 code units of the name
export const encode: (mount: Mount.Mount, mapping: Mount.TypeMapping, key: RowKey) => Effect.Effect<EntityId>;
/** Reverses an `integer` id with no lookup; undefined when the tags match no table of these mounts. */
export const decodeInteger: (mounts: readonly Mount.Mount[], id: string) => Decoded | undefined;
```

The layouts, which the signature does not determine. An `EntityId` is 26 Crockford base-32 characters, 128 bits,
most significant first:

- `integer` [F-3.2]: bits 127–112 are `0`, 111–96 the mount tag, 95–64 `tableTag(table)`, 63–0 the key as an
  unsigned 64-bit two's complement value. A real ULID has a timestamp after 1970, so its top 16 bits are never
  all zero and the two cannot collide.
- `hash` [F-3.3]: the first 128 bits of SHA-256 over `mount.name`, `mapping.table` and each key value as a
  string, joined by `\0`. Use `crypto.subtle.digest` through `Effect.promise`; it exists in node, workerd and browsers.
- `column` [F-3.1]: the column's value, which must pass `EntityId.isValid`; otherwise the effect dies with the
  table and value in the message.

- [ ] **Step 1: Write the failing tests:**

```ts
test.each([0n, 1n, -1n, 9007199254740993n, 2n ** 63n - 1n, -(2n ** 63n)])('integer id round-trips %s', async (key) => {
  const id = await run(RowId.encode(crm, contacts, [key]));
  expect(EntityId.isValid(id)).toBe(true);
  expect(RowId.decodeInteger([crm, sales], id)).toEqual({ mount: crm, mapping: contacts, key: [key] });
});
test('an integer id is stable', async () => expect(await run(RowId.encode(crm, contacts, [42n]))).toBe('<pin the value on first run>'));
test('a random id does not decode', () => expect(RowId.decodeInteger([crm], EntityId.random())).toBeUndefined());
test('a hash id is valid, stable, and differs by table', /* same key in two tables -> two ids */);
test('a column id is the column value', /* a ULID in -> the same ULID out */);
```

- [ ] **Step 2: Run** `moon run echo-orm:test -- src/RowId.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.** Use `bigint` arithmetic throughout; no `Number` conversion of a key.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 3: Rows as ECHO JSON

**Files:** `src/Row.ts`, `src/Row.test.ts`.

**Consumes:** `RowId.encode`. **Produces:**

```ts
export type SqlRow = Record<string, unknown>;
export type EchoJson = Record<string, unknown> & { id: string };
export type RowVersion = { kind: 'row'; mount: string; version: string };
export type ToJsonOptions = { mounts: readonly Mount.Mount[] }; // to find the mapping a ref targets
export const keyOf: (mapping: Mount.TypeMapping, row: SqlRow) => RowId.RowKey;
export const toEchoJson: (mount: Mount.Mount, mapping: Mount.TypeMapping, row: SqlRow, options: ToJsonOptions) => Effect.Effect<EchoJson>;
export const versionOf: (mount: Mount.Mount, mapping: Mount.TypeMapping, row: SqlRow) => RowVersion;
```

Rules: the object carries `id`, `@type`, `@meta: { keys: [{ source: '<mount>/<table>', id: '<key values joined by ,>' }] }`
[F-3.4] and one entry per mapped field. A null column is omitted. A `ref` becomes `{ '/': EID.make({ entityId }) }`
with the id of the row in the target's mapping, found by `typename` across `options.mounts`; a ref whose target
no mount maps is omitted. Codecs: `unix-ms` and `unix-s` become ISO strings, `json` is parsed, `boolean` reads
`0`/`1`. `versionOf` is `String(row[column])` for a `column` strategy and `''` when the type has none.

- [ ] **Step 1: Write the failing test.** It pins the format against ECHO's own serializer, so the expected
  value is not hand-written:

```ts
test('a mapped row equals the JSON of the same object made in ECHO', async () => {
  const json = await run(Row.toEchoJson(crmMount, contacts, contactRow, { mounts: [crmMount] }));
  const expected = Obj.toJSON(
    Obj.make(Person.Person, {
      id: json.id, fullName: 'Ada Lovelace', jobTitle: 'Engineer', emails: [{ value: 'ada@example.com' }],
      organization: Ref.fromURI(EID.make({ entityId: await run(RowId.encode(crmMount, organizations, [7n])) })),
      [Obj.Meta]: { keys: [{ source: 'crm/contacts', id: '42' }] },
    }),
  );
  expect(json).toEqual(expected);
});
test('a null column is absent, not null', /* job null -> 'jobTitle' in json is false */);
test('an enum code becomes its literal', /* phase 2 -> status 'active' */);
test('versionOf reads the version column as a string', /* ver 3 -> { kind: 'row', mount: 'crm', version: '3' } */);
```

  If `Obj.toJSON` adds keys a row cannot have (for example `@uri`), strip exactly those in the test and name
  them in a comment; do not loosen the comparison to a subset match.

- [ ] **Step 2: Run** `moon run echo-orm:test -- src/Row.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.** Add `@dxos/types` as a dev dependency for `Person` and `Organization`.
- [ ] **Step 4: Run.** Expected: 4 passed.
- [ ] **Step 5: Commit.**

### Task 4: The fixture

**Files:** `src/testing/fixture.ts`, `src/testing/mounts.ts`, `src/testing/index.ts`, `src/testing/fixture.test.ts`.

**Produces:**

```ts
export type FixtureSize = { organizations: number; contacts: number; orders: number; products: number; seed?: number };
export const createCrm: (size: FixtureSize) => Effect.Effect<void, SqlError, SqlClient>;
export const createSales: (size: FixtureSize) => Effect.Effect<void, SqlError, SqlClient>;
export const crmMount: Mount.Mount;   // name 'crm', source 'crm', tag 1
export const salesMount: Mount.Mount; // name 'sales', source 'sales', tag 2
export const Order: Type.Obj<…>;      // typename 'com.example.type.order', version '0.1.0'
export const Product: Type.Obj<…>;    // typename 'com.example.type.product', version '0.1.0'
/** Two in-memory databases, each with its own SqlClient, scoped to the caller. */
export const makeSources: (size: FixtureSize) => Effect.Effect<{ crm: SqlClient; sales: SqlClient }, SqlError, Scope>;
```

The schema [F-11.2], which is the decision here. `crm`: `organizations(org_id INTEGER PK, title, about, url, phase
INTEGER, ver INTEGER)`; `contacts(contact_id INTEGER PK, given, family, mail, job, dept, org_id, ver INTEGER)`;
`memberships(contact_id, org_id, role)` (the join table, unmapped until phase 5); indexes on `organizations(title)`
and `contacts(org_id, family)`. `sales`: `orders(order_no TEXT PK such as 'SO-000042', contact_id INTEGER, total_cents
INTEGER, placed_at INTEGER unix-ms, state INTEGER, ver INTEGER)` with an index on `orders(contact_id)`;
`products(product_id TEXT PK holding a ULID, label, price_cents INTEGER)` with no version column.

The mappings: organizations to `org.dxos.type.organization` (`integer` id; `name`←`title`, `description`←`about`,
`website`←`url`, `status`←enum `phase` with `['prospect','qualified','active','commit','reject']`); contacts to
`org.dxos.type.person` (`integer` id; `fullName`←concat `given`,`family`; `jobTitle`←`job`; `department`←`dept`;
`emails.0.value`←`mail`; `organization`←ref `org_id`); orders to `Order` (`hash` id; `total`←`total_cents`;
`placedAt`←`placed_at` codec `unix-ms`; `state`←enum `['open','paid','shipped']`; `contact`←ref `contact_id` to
person, which crosses sources); products to `Product` (`column` id, no `rowVersion`, `writable: false`).

Names come from `@dxos/random` with `random.seed(size.seed ?? 1)`; organization titles through
`random.helpers.unique`. Every eleventh contact has a null `job`, so null ordering is exercised. Insert in
batches of 500 rows inside one transaction per table.

- [ ] **Step 1: Write the failing test:** with sizes `{ organizations: 20, contacts: 200, orders: 400, products: 10 }`,
  assert the four row counts, that `Mount.validate(crmMount, catalog, { typenames })` and the same for
  `salesMount` return `[]` against the catalogs read with `PRAGMA table_info`, that every `orders.contact_id`
  names a contact, and that two runs with one seed produce the same first organization title.
- [ ] **Step 2: Run** `moon run echo-orm:test -- src/testing/fixture.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.** `makeSources` builds `layerMemory` from `@dxos/sql-sqlite/Platform` twice with
  `Layer.build` and reads `SqlClient` from each context.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit.**

### Task 5: SQLite compiler — filters, order, limit

**Files:** `src/sqlite/compile.ts`, `src/sqlite/compile.test.ts`.

**Consumes:** `Mount`, `QueryAST` from `@dxos/echo-protocol`. **Produces:**

```ts
export type Statement = { sql: string; params: unknown[] };
export type Compiled = {
  mapping: Mount.TypeMapping;
  statement: Statement;
  /** The order the rows come back in: each sort expression's alias and direction, ending with the key columns. */
  order: readonly { alias: string; direction: 'asc' | 'desc' }[];
  /** A predicate named a field the mapping lacks; the statement returns no rows [F-4.4]. */
  truncated: boolean;
};
export type CompileRequest = {
  mount: Mount.Mount; query: QueryAST.Query; limit: number;
  after?: readonly unknown[];                                        // Task 6
  constrain?: { field?: string; keys: readonly RowId.RowKey[] };     // Task 6
  resolveId: (id: string) => RowId.Decoded | undefined;              // for filters by id
};
export class UnsupportedQueryError extends Data.TaggedError('UnsupportedQueryError')<{ message: string }> {}
export const compile: (request: CompileRequest) => Either.Either<Compiled, UnsupportedQueryError>;
```

Supported in this task: clauses `select`, `filter`, `order` (kind `property`), `limit`, `skip`, `options`, `from`;
filters `object` (typename, `props`, `id`), `compare`, `in`, `range`, `not`, `and`, `or`, `text-search`. Anything
else is `UnsupportedQueryError` naming the node type.

Decisions the tests alone do not fix:

- The select list is every mapped column plus `CAST("<key>" AS TEXT) AS "__key<n>"` per id column, so a key above
  2^53 is not rounded by the driver, and one `"__o<n>"` alias per order expression.
- `ORDER BY` always ends with the key columns ascending, so the order is total.
- `skip` above `10,000` compiles to `OFFSET 10000` and sets `truncated` [F-4.10]. The statement's `LIMIT` is
  `min(request.limit, the query's own limit, 1000)` [F-9.1].
- An unmapped field in a predicate or an order gives `truncated: true` and the statement `SELECT … WHERE 0`.
- `in` with no values compiles to `0`. A filter by id keeps the ids that `resolveId` places in this mapping.
- `text-search` is `LIKE ? ESCAPE '\'` over every `column` and `concat` field, with `\`, `%` and `_` escaped
  in the parameter.
- An `enum` field compares against the index of the literal; a literal not in `values` compiles to `0`.

- [ ] **Step 1: Write the failing tests.** Each compiles a query built with `Query`/`Filter`/`Order` from
  `@dxos/echo`, runs the statement on the crm fixture, and checks rows; the SQL text is asserted only where noted.

```ts
test('type filter returns every row up to the limit', /* limit 10 -> 10 rows, mapping.table 'organizations' */);
test('compare, in and range on mapped fields', /* name eq, status in ['active','commit'], ver range */);
test('and, or and not', /* matches the same rows as a JS filter over all rows */);
test('order by a property, descending, is total', /* equal titles keep key order */);
test('skip and limit', /* skip 10 limit 10 equals rows 10..19 of limit 20 */);
test('skip above 10,000 is cut and reported', /* truncated true; statement.sql contains 'OFFSET 10000' */);
test('an unmapped field reports truncated and returns nothing', /* Filter.type(Person, { nickname: 'x' }) */);
test('an empty in list returns nothing and is valid SQL');
test('text search treats % and _ as text', /* insert title '50% off_now'; search '50%' -> 1 row; search '5_%' -> 0 */);
test('an identifier with a quote is quoted', /* a mount naming table `we"ird` -> sql contains '"we""ird"' and runs */);
test('an unsupported clause is a typed error', /* Either.isLeft, message 'Query clause is not supported: …' */);
```

- [ ] **Step 2: Run** `moon run echo-orm:test -- src/sqlite/compile.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.** Port the structure of the spike's `compiler.ts` (`Selection`, `Fragment`,
  `fieldExpression`); the differences are the list above.
- [ ] **Step 4: Run.** Expected: 11 passed.
- [ ] **Step 5: Commit.**

### Task 6: SQLite compiler — keyset position, key batches, joins within a source

**Files:** modify `src/sqlite/compile.ts`, `src/sqlite/compile.test.ts`.

**Produces:** `CompileRequest.after` and `constrain` take effect; clauses `reference-traversal` and
`incoming-references` compile when both types are in `request.mount`; and

```ts
/** The keyset position of a row: its order values, then its key values, as the statement returned them. */
export const positionOf: (compiled: Compiled, row: Row.SqlRow) => unknown[];
```

The keyset predicate, which is the algorithm here. For order terms `e1 … en` (the key columns last) and position
`v1 … vn`, the rows after the position are `t1 OR (e1 IS v1 AND (t2 OR (e2 IS v2 AND …)))`, where `ti` is:

| direction | `vi` not null | `vi` null |
| --------- | ------------- | --------- |
| asc       | `ei > ?`      | `ei IS NOT NULL` |
| desc      | `ei < ? OR ei IS NULL` | `0` |

SQLite sorts null first ascending and last descending, which is what the table encodes. `IS` is used for the
equality so a null equals a null.

`constrain` adds `<column> IN (SELECT value FROM json_each(?))` with the keys as one JSON array parameter
[F-9.5]; the column is the type's key when `field` is absent, else the column of that `ref` field. A traversal
within one mount is a semi-join, as in the spike's `semiJoin`.

- [ ] **Step 1: Write the failing tests:**

```ts
test('pages by position cover every row once', /* order by jobTitle (has nulls) asc, limit 7: walk with
  positionOf(last row) until a short page; concatenation equals the unpaged result, 200 rows, no repeats */);
test('the same walk, descending', /* same assertion with Order.property('jobTitle', 'desc') */);
test('the same walk over two order terms', /* department asc, fullName desc */);
test('constrain by key returns exactly those rows', /* 3 keys -> 3 rows; params.length is 1 */);
test('constrain by a ref field', /* contacts where org_id in [1, 2] */);
test('constrain takes 5,000 keys in one parameter');
test('a traversal within the source is one statement', /* organization of contacts named X; one statement, rows are organizations */);
test('incoming references within the source', /* contacts of organization 3 */);
```

- [ ] **Step 2: Run.** Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `moon run echo-orm:test -- src/sqlite/compile.test.ts`. Expected: 19 passed.
- [ ] **Step 5: Commit.**

### Task 7: The adapter and its contract suite

**Files:** `src/SourceAdapter.ts`, `src/sqlite/SqliteAdapter.ts`, `src/testing/contract.ts`,
`src/sqlite/SqliteAdapter.test.ts`.

**Consumes:** `compile`, `positionOf`, `Row.keyOf`. **Produces:**

```ts
// SourceAdapter.ts
export type SourceState = { mount: string; state: 'ok' | 'failed' | 'timeout' | 'unreachable'; truncated: boolean; scan: boolean; sqlMs: number };
export type SourceQuery = CompileRequest; // mount, query, limit, after, constrain, resolveId
export type SourceAnswer = {
  mapping: Mount.TypeMapping;
  rows: readonly Row.SqlRow[];
  positions: readonly unknown[][];   // positions[i] is the keyset position of rows[i]
  state: SourceState;
};
export class SourceError extends Data.TaggedError('SourceError')<{ mount: string; message: string; cause?: unknown }> {}
export interface SourceAdapter {
  introspect(): Effect.Effect<Mount.Catalog, SourceError>;
  query(request: SourceQuery): Effect.Effect<SourceAnswer, SourceError | UnsupportedQueryError>;
  limits(): { maxParams: number; maxStatementBytes: number; maxRowBytes: number };
}
// sqlite/SqliteAdapter.ts
export const make: (sql: SqlClient.SqlClient) => SourceAdapter; // limits: 32766, 1_000_000, 1_000_000 for node SQLite
// testing/contract.ts — registers vitest tests; `makeAdapter` gets the fixture size and returns a scoped adapter.
export const adapterContract: (name: string, makeAdapter: (size: FixtureSize) => Effect.Effect<SourceAdapter, unknown, Scope>) => void;
```

`scan` is always `false` in this phase and `sqlMs` is measured with `performance.now()` around the statement.
`mutate` joins the interface in phase 3. A driver error becomes `SourceError`; it is never thrown.

- [ ] **Step 1: Write the contract suite** in `testing/contract.ts` (the read half of T-9):

```ts
test('introspect lists every table with its columns and primary key');
test('query returns rows, one position each, and state ok');
test('a query over a missing table fails with SourceError, not a defect');
test('a key above 2^53 keeps its value', /* insert contact 9007199254740993; Row.keyOf(row) is [9007199254740993n] */);
test('limits are positive integers');
```

  and `SqliteAdapter.test.ts`, which is one line: `adapterContract('sqlite memory', (size) => …)`.

- [ ] **Step 2: Run** `moon run echo-orm:test -- src/sqlite/SqliteAdapter.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 5 passed.
- [ ] **Step 5: Commit.**

### Task 8: The id store for hash ids

**Files:** `src/MountIdStore.ts`, `src/MountIdStore.test.ts`.

**Produces:**

```ts
export type Entry = { id: string; mount: string; table: string; key: RowId.RowKey };
export interface MountIdStore {
  /** One insert-or-ignore statement for the batch [F-3.3]. */
  record(entries: readonly Entry[]): Effect.Effect<void, SqlError>;
  lookup(ids: readonly string[]): Effect.Effect<ReadonlyMap<string, Entry>, SqlError>;
}
/** Creates table `mountIds(id TEXT PRIMARY KEY, mount TEXT, tableName TEXT, key TEXT)` if absent. */
export const make: (sql: SqlClient.SqlClient) => Effect.Effect<MountIdStore, SqlError>;
```

`key` is stored as a JSON array of strings; a `bigint` is written as its decimal string and read back by the
caller, who knows the id strategy. An entry batch larger than 500 is split.

- [ ] **Step 1: Write the failing tests:** record then lookup returns the entries; recording an id twice keeps
  the first and does not fail; a lookup of an unknown id is absent from the map; 1,200 entries record and read back.
- [ ] **Step 2: Run** `moon run echo-orm:test -- src/MountIdStore.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 4 passed.
- [ ] **Step 5: Commit.**

### Task 9: The federator — routing, merge, cursor

**Files:** `src/Federator.ts`, `src/Federator.test.ts`.

**Consumes:** `SourceAdapter`, `Row.toEchoJson`, `Row.versionOf`, `RowId`, `MountIdStore`. **Produces:**

```ts
export type FederatorOptions = {
  mounts: readonly Mount.Mount[];
  adapters: Readonly<Record<string, SourceAdapter>>; // by Mount.source
  ids: MountIdStore;
};
export type QueryRequest = { query: QueryAST.Query; cursor?: string; limit?: number };
export type QueryAnswer = { rows: Row.EchoJson[]; versions: Row.RowVersion[]; next?: string; sources: SourceState[] };
export class QueryRefusedError extends Data.TaggedError('QueryRefusedError')<{ reason: 'cursor' | 'hops' | 'unsupported'; message: string }> {}
export interface Federator {
  /** False for a query that names no mapped type and filters by no id [F-4.2]. */
  serves(query: QueryAST.Query): boolean;
  query(request: QueryRequest): Effect.Effect<QueryAnswer, QueryRefusedError>;
}
export const make: (options: FederatorOptions) => Federator;
```

How a query runs:

1. Find the query's typename by peeling `order`, `limit`, `skip`, `options`, `from` and `filter` clauses down to
   the `select`. Every mount with a mapping for it takes part [F-4.3]. No typename and no id: answer
   `{ rows: [], versions: [], sources: [] }`.
2. The effective limit is `min(request.limit ?? the query's limit ?? 500, 1000)`. When the query had no limit
   and none was passed, every source state has `truncated: true` [F-4.8].
3. Ask every taking-part adapter concurrently for `limit` rows after its own position. An adapter that fails,
   or that `adapters` lacks, contributes no rows and a state of `failed` or `unreachable`; the others still
   answer [F-8.6]. `UnsupportedQueryError` from every adapter becomes `QueryRefusedError('unsupported')`.
4. Merge-sort the answers by their positions and cut to the limit [F-4.6]. Compare term by term in the
   direction of each order term: null first ascending; numbers numerically; strings by UTF-8 byte order, which
   is SQLite's `BINARY` collation (compare with `TextEncoder` bytes, not `<` or `localeCompare`).
5. Convert the kept rows with `Row.toEchoJson`; record the ids of `hash` mappings in `options.ids` with one
   `record` call per query.
6. `next` is present when any source returned a full page or has rows left after the cut. It is base64url of
   `JSON.stringify({ queryHash, positions })`, where `positions[mount.name]` is the position of the last row
   kept from that source (unchanged from the incoming cursor when none was kept) and `queryHash` is the hex
   SHA-256 of `JSON.stringify(query)`. A cursor whose hash differs, or that does not parse, is
   `QueryRefusedError('cursor')`. A `bigint` in a position is written as `{ $big: '<decimal>' }`.

- [ ] **Step 1: Write the failing tests,** over `makeSources` and a second crm database (`crm2`, tag 3, the
  same schema, another seed) so two mounts map `Organization`:

```ts
test('serves a typed query and not an untyped one', /* Filter.type(Organization) true; Filter.everything() false */);
test('one mount: rows are ECHO JSON with a version each', /* limit 10 -> 10 rows; versions[i].mount 'crm' */);
test('two mounts merge in the query order', /* order by name, limit 50: names are sorted by UTF-8 bytes and come from both */);
test('names that are not ASCII merge without loss', /* insert 'Šimić', 'Zhang', 'Ångström', 'aardvark' across both
  mounts; walk pages of 3 by cursor; every title appears once, and the order equals a byte-order sort */);
test('walking the cursor returns every row once', /* limit 37 until next is absent: 40 organizations, no repeats */);
test('no limit means 500 and truncated', /* 1,200 contacts -> 500 rows, sources[0].truncated true */);
test('a limit above 1,000 is cut to 1,000');
test('a cursor from another query is refused', /* reason 'cursor' */);
test('a garbage cursor is refused', /* cursor 'x' -> reason 'cursor' */);
test('a source that fails does not hide the others', /* adapter whose query fails -> rows from crm only,
  sources has { mount: 'crm2', state: 'failed' } */);
test('a mount with no adapter is unreachable');
test('hash ids are recorded once per query', /* query orders limit 5 -> ids.lookup(all 5 ids) has 5 entries */);
```

- [ ] **Step 2: Run** `moon run echo-orm:test -- src/Federator.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: 12 passed.
- [ ] **Step 5: Commit.**

### Task 10: The federator — ids and a hop across sources

**Files:** modify `src/Federator.ts`, `src/Federator.test.ts`.

**Produces:** no new exports. `Federator.query` now answers filters by id for all three strategies and
traversals whose two types live in different mounts; `resolveId` handed to adapters is backed by this routing.

Routing an id [F-5.4]: `RowId.decodeInteger` first; the ids left go to `ids.lookup` in one call; the ids still
left are sent, in one `constrain` query per `column`-strategy table, to that table's adapter. An id no step
places is absent from the answer and is not an error.

A hop across sources [F-4.5], for `reference-traversal` (anchor type has the ref) and `incoming-references`
(the other type has the ref) when the two mappings are in different mounts: run the anchor selection on its
source with limit 1,000; collect the keys (the ref column's values, or the anchor's own keys); run the other
side on its source with `constrain` and the outer order, limit and position. That is one statement per source.
An anchor that returns 1,000 rows marks its source `truncated`. A query with a second cross-source hop is
`QueryRefusedError('hops')`. When both mappings share a mount the whole AST goes to that adapter (Task 6).

- [ ] **Step 1: Write the failing tests:**

```ts
test('a query by integer id returns the row', /* id from a previous answer */);
test('a query by hash id returns the row after a new federator is made over the same id store');
test('a query by column id returns the row', /* a product */);
test('ids of three strategies in one filter', /* Filter.id(a, b, c) with a typename each -> each row once */);
test('an unknown id returns nothing', /* EntityId.random() -> rows [] */);
test('orders of a contact cross sources in one statement each', /* T-7: wrap both adapters to count query
  calls; Query.select(Filter.id(contact)).referencedBy(Order, 'contact') -> the contact's orders; counts {crm: 1, sales: 1} */);
test('the contact of an order crosses back', /* Query.select(Filter.id(order)).reference('contact') -> one Person */);
test('two hops across sources are refused', /* reason 'hops' */);
```

- [ ] **Step 2: Run.** Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `moon run echo-orm:test -- src/Federator.test.ts`. Expected: 20 passed.
- [ ] **Step 5: Commit.**

### Task 11: The differential suite

**Files:** `src/differential.test.ts`, `README.md`; dev dependency `@dxos/echo-client`.

**Consumes:** everything above; `EchoTestBuilder` from `@dxos/echo-client/testing`.

One dataset is loaded twice [T-8]: as a mount through the federator, and as replicated objects in an
`EchoTestBuilder` database (types `Organization`, `Person`, `Order`, `Product`), where each object is made from
the federator's own row with `Obj.make` and carries the same `@meta` key. Refs on the replicated side point at
the replicated copy of the target. Each query of the corpus runs against both, and the two results are compared
as lists of meta keys for ordered queries and as sets otherwise. Sizes: 20 organizations, 200 contacts, 400 orders.

The corpus, at least: each type alone; `compare` on a string, a number and an enum; `in`; `range` on `total`;
`and`/`or`/`not`; order ascending and descending on `name` and on `total`; limit with order; a filter by id; the
contacts of an organization; the organization of a contact; the orders of a contact.

- [ ] **Step 1: Write the suite** as `test.each(corpus)`. Order comparisons use ASCII-only names (pass
  `seed` and filter the generator, or order by `total`), because the replicated side does not sort by UTF-8 bytes;
  say so in a one-line comment.
- [ ] **Step 2: Run** `moon run echo-orm:test -- src/differential.test.ts`. Every case must pass. A case that
  cannot is a finding: fix the federator when it is wrong; when ECHO's own answer differs by design, move the
  case to a `KNOWN_DIFFERENCES` list in the file with the reason, and report the list.
- [ ] **Step 3: Write `README.md`:** what the package is, its namespaces, a 15-line example that makes a
  federator over `makeSources` and runs one query, and the phases still to come.
- [ ] **Step 4: Run everything:** `moon run echo-orm:test`, `moon run echo-orm:lint`, `moon run echo-orm:build`,
  `pnpm check-slices`, `pnpm knip`. Expected: all pass.
- [ ] **Step 5: Update `.agents/projects/echo-orm/TASKS.md`** (phase 1 checked, the known differences listed)
  and commit.

## After this plan

Phase 2 puts the federator behind a `MountService` contract and plugs it into `space.db`; the spike's `mount.ts`
shows the two seams. No changeset is needed for phase 1: the package is private and nothing published changes.
