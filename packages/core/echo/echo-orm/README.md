# @dxos/echo-orm

Runs ECHO queries over SQL tables that ECHO does not own. You describe each table as an ECHO type in a `Mount`, and
the `Federator` answers a query with rows in the form of ECHO objects.

This is phase 1. The federator only reads, and the ECHO client does not use it yet: `db.query` does not reach a mount.

## Example

```ts
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import { Filter, Order, Query } from '@dxos/echo';
import { Federator, type Mount, MountIdStore, SqliteAdapter } from '@dxos/echo-orm';
import type { SpaceId } from '@dxos/keys';
import { Organization } from '@dxos/types';

const crm: Mount.Mount = {
  name: 'crm',
  source: 'crm',
  tag: 1,
  types: [
    {
      typename: 'org.dxos.type.organization',
      version: '0.1.0',
      table: 'organizations',
      id: { kind: 'integer', columns: ['org_id'] },
      writable: false,
      fields: [{ kind: 'column', field: 'name', column: 'title' }],
    },
  ],
};

const listOrganizations = (spaceId: SpaceId, crmSql: SqlClient.SqlClient, idsSql: SqlClient.SqlClient) =>
  Effect.gen(function* () {
    const federator = Federator.make({
      mounts: [crm],
      adapters: { crm: SqliteAdapter.make(crmSql) },
      ids: yield* MountIdStore.make(idsSql),
      spaceId,
    });

    const { ast: query } = Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc'));
    const first = yield* federator.query({ query, limit: 50 });
    const second = first.next ? yield* federator.query({ query, limit: 50, cursor: first.next }) : undefined;
    return [...first.rows, ...(second?.rows ?? [])];
  });
```

With `spaceId`, the refs that a row shows are [addresses](#addresses).

`next` is absent on the last page. `sources` holds one state per mount, which says whether the mount answered and
whether its answer is `truncated`. `total` is the number of rows that match,
and is there only when every source counts them, which SQLite does not do.

`MountIdStore.make` creates its own table, so it takes a client of your own database (`idsSql`). Never give it the
client of a mounted source, whose schema must stay as it is.

`@dxos/echo-orm/testing` has a larger example: two databases, `crm` and `sales`, with their mounts and a row generator.

## Namespaces

| Namespace       | What it holds                                                                             |
| --------------- | ----------------------------------------------------------------------------------------- |
| `Mount`         | The mapping of one source: its types, fields and id strategies, and `validate`.           |
| `Federator`     | Splits a query over the mounts, merges their answers and pages by cursor.                 |
| `SourceAdapter` | The interface one SQL backend implements.                                                 |
| `SqliteAdapter` | The `SourceAdapter` for SQLite, over an Effect `SqlClient`.                               |
| `MountIdStore`  | Remembers which row a `hash` or `column` id names.                                        |
| `Limits`        | The default limit and the caps on a page and on `skip`.                                   |
| `RowId`         | Turns a row's key into an object id and back, and into the row's `echo-fk` address.       |
| `Row`           | Turns a row into ECHO JSON.                                                               |

`adapterContract` in `@dxos/echo-orm/testing/contract` holds the tests every adapter must pass.

## Limits

**Read only.** `mutate` fails with `NotSupportedError`.

**SQLite 3.44 or later.** A `concat` field compiles to `concat_ws`, which older versions lack.

### Mounts

- `Federator.make` checks only that no two mounts have one name, and throws when they do. Check each mount first, and
  use no mount that has an error.
  - For a SQL mount, call `Mount.validate` with the catalog that the adapter's `introspect` returns.
  - For a web API mount, call `Mount.validateStructure`, which needs no catalog and no network. Then call
    `HttpAdapter.check`, which makes the same checks and asks the service whether it takes the names in the mount. Do not
    call `Mount.validate`: a web API has no catalog, so every type is reported as `Table not in source`.
- A mount's `name` holds only letters, digits and `-._~`. It is part of each [address](#addresses), so do not change it.
  `label` is the text to show a person.
- Each of these checks sees one mount at a time. `Mount.validateSet` finds two mounts with one `name`. Give every mount
  its own `tag` too, which nothing checks, and pass the types of the other mounts as `typenames` when a ref crosses to
  one.
- A column that holds booleans needs the `boolean` codec. Without it the field shows 0 or 1, and a filter on `true` or
  `false` matches nothing.
- A web API mount must declare `codec: 'number'` on a column that holds numbers and `codec: 'boolean'` on one that
  holds booleans, even where the service already stores the value to show. Without it a filter with a number or a boolean
  is not sent, and the answer is cut and reported as `truncated`.
- A table is mapped by one type of a mount. `extras` is refused, as nothing reads it yet.
- A filter or an order on a list element, such as `emails.0.value`, works only when the mount maps no later element of
  that list. A null leaves no gap in a list, so another column could show there; the answer is cut instead.
- The five codecs below read a stored value by a grammar, in the row and in a filter or an order alike. A value outside
  it, such as a blob, is absent. The `bytes` codec shows a blob as an ECHO bytes value.
- A row whose key holds half of a surrogate pair has no address. It is left out, and the answer is reported as
  `truncated`. With a `spaceId` the same holds for a row with a ref to such a key. The exception is SQL, where such a
  row inside a `skip` is counted as skipped and the answer is not marked `truncated`.
- An integer above 2^53 in the column of a plain field fails its whole source for that page, and so it does for a field
  with one of these codecs that reads the same column.

| Codec               | What it reads                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| `number`            | A finite number, or text that is a sign (optional), digits, and a point with digits (optional).    |
| `boolean`           | What `number` reads, where 0 is false and the rest true, and the text `true` or `false`.           |
| `unix-ms`, `unix-s` | What `number` reads, cut to a millisecond, from the year 0 to 9999.                                |
| `string`            | Text without a zero byte, an integer, and a real of up to 15 digits from 0.0001 to 2^53 in size.   |

- Text such as `0x10`, `1e3`, `.5`, `Infinity` or ` 12 ` is therefore no number. Neither is text with a fraction of more
  than 15 digits in all, or an integer beyond 2^63. ISO text is no time under `unix-ms` or `unix-s`.
- A time equals only the text its row shows, such as `2025-06-01T00:00:00.000Z`. An operand in another spelling, such as
  `2025-06-01T00:00:00Z`, matches no row, though `gt`, `lt` and a range take it.

### Size of an answer

- A query with no limit gets at most 500 rows. It is reported as `truncated` when more rows exist. A source that
  returns exactly as many rows as it was asked for counts as having more; the next page is then empty.
- A page holds at most 1,000 rows and 4 MB. A page cut at a cap is `truncated`, and `next` continues it.
- `skip` goes up to 10,000. A longer skip is cut to that and reported as `truncated`; under
  a traversal it matches nothing instead. Each source applies the skip to
  its own rows, so use the cursor for exact pages over several mounts.

### Queries

- A query that names neither a mapped type nor an id does not reach a mount.
- A filter or an order on a field the mount does not map returns no rows from that mount, and reports `truncated`.
- These are refused as `unsupported`: unions, set differences, relations, parent and child traversals, aggregates,
  vector search, an order by anything but a property, and a filter or an order after a `limit` or `skip`.
- The filters that work are by type, by id, by property and by text, joined with `and`, `or` and `not`. A property
  filter is a comparison, `in` or a range. All others are refused as `unsupported`: `contains`, `in-query`, `tag`,
  `annotation`, `timestamp`, `feed-cursor`, `child-of`, `has-parent`, `mnemonic`, `changes`, a filter by foreign key or
  meta key, and a filter on the properties of a nested object. A web API takes `contains` on a ref to many rows, and
  cuts the answer for the others.
- On a web API, `contains` needs a `filter` parameter on the `many` ref in the mount. Without one the answer is empty and
  `truncated`. The same holds when the path of the ref has an indexed element, such as `authors.0.id`, or more than one
  `*`.
- A value compares only with a value of the same type, as in ECHO: the number 12 is not equal to the text `12`.
- With a `spaceId`, a ref operand is read only as an [address](#addresses) of that space. An `echo:` URI, an address of
  another space, an unknown mount or table, and a malformed address match no row. `neq` then matches every row. The
  answer is not `truncated`.
- Without a `spaceId`, a ref operand that names its space, such as `echo://<space>/<id>`, cuts the answer when a mapped
  row has the same id. The refs a row shows then name no space, and a source does not know which space it is in.
- A ref operand that names a row keyed by several columns matches no row.
- An `in` list on a ref also takes the URI as text. `gt`, `gte`, `lt`, `lte` and a range on a ref match no row.
- A web API may ignore the case of text. The adapter drops the rows that are not equal to the value as ECHO compares it,
  so `eq` and `in` are exact. A `neq` on text is reported as `truncated`, as the service may leave out rows that pass.
- Text search looks for one literal substring in each text column, enum literal and text constant. ECHO splits the text
  into terms and finds them in any order. Text search leaves out numbers and times stored as numbers, and in columns it
  ignores case in ASCII only.

### Traversals

A query may cross from one source to another once. Crossing twice is refused with the reason `hops`. These are refused
as `unsupported`:

- A second traversal after the crossing, such as order to contact to organization. The other direction, organization to
  contacts to orders, works.
- A second traversal after an anchor that has a `limit` and is held by several mounts.
- `referencedBy(T)` across sources with no property, when two ref fields of `T` fit.

A crossing reads at most 1,000 anchor rows and reports `truncated` past that. It reads the anchor again on each page.

### Failures

- A source that fails on the first page is named in `sources`, and the answer holds the rows of the others. Later pages
  leave that source out too.
- A request to a web API that carries an API key follows no redirect. A redirect fails the source, also for a read by id.
- When a source fails on a later page, the page is empty and `next` is the same cursor. Send it again to retry.

### Addresses

A row of a mounted source has the address `echo-fk:<space>:<mount>:<id>`, for example
`echo-fk:BA25QRC2FEWCSAMRP4RZL65LWJ7352CKE:crm:organizations%2F12`.

- `<mount>` is the `name` of the mount. Do not change the name, or the stored addresses name no row.
- The id from the mount is `<table>/<key>`. A comma separates the values of a key of several columns. The table and each
  value are percent-encoded: only letters, digits and `-._~` stay as they are.
- `<id>` is that text, percent-encoded one more time. Thus `/` shows as `%2F`.
- A row has only one form of its address. Compare two addresses as text.
- The foreign key in the row's `@meta` is the same pair: `source` is the mount name, and `id` is `<table>/<key>`.
- `Federator.make` with a `spaceId` shows each ref between rows as an address, and reads a ref operand as one. Without a
  `spaceId`, those refs are `echo:` ids.

`Federator.read(addresses)` reads rows by address. The rows are not in the order of the addresses.

- An address of another space, of an unknown mount or of an unknown table names no row. A malformed address also names
  none. Without a `spaceId`, no address names a row.
- One call reads at most 1,000 rows of each table and 4 MB in all. A web API also has its own limit on the number of
  keys.
- There is no `next`. A mount with a cut answer is `truncated`. The state is for each mount, not for each address. Thus a
  missing row is gone only when its mount is `ok` and not `truncated`.

### Ids

- An `integer` id needs an integer key column.
- A `hash` or `column` id uses the key as text, so 1 and `1` are the same key.
- Each page writes the `hash` and `column` ids of the rows it reads, and those their refs name, to the id store. That
  includes rows read and not returned. A read of such ids therefore needs an id store that can be written.

### Order

- Null sorts first ascending and last descending.
- Text sorts by its UTF-8 bytes. ECHO sorts by UTF-16 code units, which differs only for characters outside the Basic
  Multilingual Plane.
- An enum sorts by its literal, not by the code in the column.
- Rows with no order, and rows that tie, go by key. ECHO uses the object id, so a `limit` with no order can keep other
  rows. Rows of several mounts that tie go by mount name, then by table, then by key.

### Speed

These do not use an index:

- paging by a `hash` or `column` key
- a filter by a key of several columns
- a sort by a ref to a type with an `integer` id
- a sort by a column declared with a collation other than `BINARY`
- a sort by an enum or a `concat` field
- a filter or a sort by a column with the `string`, `number`, `boolean`, `unix-ms` or `unix-s` codec, which is converted
  first; in a SQL mount, leave the codec out where the column already stores the value to show
- text search

## Tests

`src/differential.test.ts` runs the same queries here and in an ECHO database that holds the same objects. The tests
marked `defect:` hold the answers that differ and should not.

## Later phases

- **Phase 2, client read path.** Mapped rows show in `useQuery`.
- **Phase 3, writes.** Changes to a mapped object reach its row, with a write state and change notices.
- **Phase 4, cache and offline.** Rows and results are kept locally, and a stale answer is marked.
- **Phase 5, typed objects.** Mappings bind to existing types and are checked, with tools that read a schema.
- **Phase 6, EDGE.** `dxos/edge` hosts the federator, with adapters for D1 and Durable Objects.
- **Phase 7, performance.** A perf scenario, scan detection and enforced limits.

[DESIGN.md](../../../../.agents/projects/echo-orm/DESIGN.md) has the phases in full, and
[SPEC.mdl](../../../../.agents/projects/echo-orm/SPEC.mdl) the decisions.
