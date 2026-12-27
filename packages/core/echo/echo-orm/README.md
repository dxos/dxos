# @dxos/echo-orm

Runs ECHO queries over SQL tables that ECHO does not own. You describe each table as an ECHO type in a `Mount`, and
the `Federator` answers a query with rows in the form of ECHO objects.

This is phase 1. The federator only reads, and the ECHO client does not use it yet: `db.query` does not reach a mount.

## Example

```ts
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import { Filter, Order, Query } from '@dxos/echo';
import { Federator, type Mount, MountIdStore, SqliteAdapter } from '@dxos/echo-orm';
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

const listOrganizations = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const federator = Federator.make({
    mounts: [crm],
    adapters: { crm: SqliteAdapter.make(sql) },
    ids: yield* MountIdStore.make(sql),
  });

  const { ast: query } = Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc'));
  const first = yield* federator.query({ query, limit: 50 });
  const second = first.next ? yield* federator.query({ query, limit: 50, cursor: first.next }) : undefined;
  return [...first.rows, ...(second?.rows ?? [])];
});
```

`next` is absent on the last page. `sources` holds one state per mount, which says whether the mount answered and
whether its answer is `truncated`. `MountIdStore.make` creates its own table, so give it a database you may write to.
The example uses the CRM database for both.

`@dxos/echo-orm/testing` has a larger example: two databases, `crm` and `sales`, with their mounts and a row generator.

## Namespaces

| Namespace       | What it holds                                                                             |
| --------------- | ----------------------------------------------------------------------------------------- |
| `Mount`         | The mapping of one source: its types, fields and id strategies, and `validate`.           |
| `Federator`     | Splits a query over the mounts, merges their answers and pages by cursor.                 |
| `SourceAdapter` | The interface one SQL backend implements.                                                 |
| `SqliteAdapter` | The `SourceAdapter` for SQLite, over an Effect `SqlClient`.                               |
| `MountIdStore`  | Remembers which row a `hash` or `column` id names.                                        |
| `RowId`         | Turns a row's key into an object id, and an `integer` id back into the key.               |
| `Row`           | Turns a row into ECHO JSON.                                                               |

`adapterContract` in `@dxos/echo-orm/testing/contract` holds the tests every adapter must pass.

## Limits

**Read only.** `mutate` fails with `NotSupportedError`.

**SQLite 3.44 or later.** A `concat` field compiles to `concat_ws`, which older versions lack.

### Size of an answer

- A query with no limit gets at most 500 rows and is always reported as `truncated`.
- A page holds at most 1,000 rows and 4 MB. A page cut at a cap is `truncated`, and `next` continues it.
- `skip` goes up to 10,000. A longer skip is cut to that and reported as `truncated`; under
  a traversal it matches nothing instead. Each source applies the skip to
  its own rows, so use the cursor for exact pages over several mounts.

### Queries

- A query that names neither a mapped type nor an id does not reach a mount.
- A filter or an order on a field the mount does not map returns no rows from that mount, and reports `truncated`.
- These are refused as `unsupported`: unions, set differences, relations, parent and child traversals, aggregates,
  vector search, an order by anything but a property, and a filter or an order after a `limit` or `skip`.
- A value compares only with a value of the same type, as in ECHO: the number 12 is not equal to the text `12`.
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
- When a source fails on a later page, the page is empty and `next` is the same cursor. Send it again to retry.

### Ids

- An `integer` id needs an integer key column.
- A `hash` or `column` id needs a text key column. A filter by id does not find the integers of a column that has no
  declared type.

### Order

- Null sorts first ascending and last descending.
- Text sorts by its UTF-8 bytes. ECHO sorts by UTF-16 code units, which differs only for characters outside the Basic
  Multilingual Plane.
- An enum sorts by its literal, not by the code in the column.
- Rows with no order, and rows that tie, go by key. ECHO uses the object id, so a `limit` with no order can keep other
  rows.

### Speed

These do not use an index:

- paging by a `hash` or `column` key
- a filter by a key of several columns
- a sort by a ref to a type with an `integer` id
- a sort by a column declared with a collation other than `BINARY`
- a sort by an enum or a `concat` field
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
