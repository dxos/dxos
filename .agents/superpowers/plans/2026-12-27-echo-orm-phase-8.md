# ECHO ORM phase 8: web API sources — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@dxos/echo-orm` answers an ECHO query AST from a web API, through a new `HttpAdapter` and an OpenAlex
`ServiceProfile`, with tests that need no network.

**Architecture:** `HttpAdapter` implements the existing `SourceAdapter` interface. It compiles the query AST and the
mapping to a service-neutral `HttpPlan`, a `ServiceProfile` turns the plan into a `Request` and a `Response` into
records, and each record is flattened to a `Row.SqlRow` so `Row.toEchoJson` builds the object unchanged. Tests run the
adapter against a fetch-shaped function that serves fixture rows with OpenAlex's parameters.

**Tech stack:** TypeScript, Effect 4 (`Effect`, `Schema`, `Result`), the platform `fetch` (injected, wrapped once with
`Effect.tryPromise`), `@dxos/echo` (query AST), vitest with `@effect/vitest`.

**Spec:** `.agents/projects/echo-orm/SPEC.mdl` (id `org.dxos.echo-orm`), feature F-15, scenarios T-13 to T-16,
decisions D-67 to D-75. Read `src/sqlite/compile.ts` and `src/sqlite/SqliteAdapter.ts` before Task 4: the http
compiler handles the same AST cases and the adapter returns the same `SourceAnswer`.

## Scope

In: mapping additions [F-15.3, F-15.4, F-15.9], positions that carry adapter values [F-15.5], the `limited` state and
`sourceOrder` [F-15.11, F-15.18], `HttpAdapter` [F-15.1, F-15.2, F-15.6 to F-15.10, F-15.13, F-15.17], the OpenAlex
profile and mount, the in-process service [F-15.16], the mount probe [F-15.15], recorded responses.

Out, with the phase that owns it: the EDGE result cache and its lifetime [F-15.12], the stored secret [F-15.14,
beyond passing a key string] and `Source` / `HttpEndpoint` records — phase 6. Stale answers from the client cache
[T-15, second half] — phase 4. The `OpenAlex` story in `stories-orm` — its own task after this plan.

## Global constraints

- All code in `packages/core/echo/echo-orm`; new files under `src/http/` and `src/testing/`.
- No new dependency. No Cloudflare package, and `@dxos/echo-client` stays in `devDependencies`.
- No test calls the network. The live service is called only by Task 7's recording step, by hand.
- The mapping holds identifiers only: parameter names and paths, never a URL or a query string [F-2.1].
- Every type of an http mount is read-only [F-15.13].
- Limits, verbatim from the spec: page size 200, keys in one filter 100, offset 10,000, 50 requests for one query.
- Relative imports carry `.ts`; namespace modules start with `// @import-as-namespace`; no casts, no `!`.
- Run one test file with `pnpm --filter @dxos/echo-orm exec vitest run --project=node <file>`; typecheck with
  `npx tsc --noEmit -p tsconfig.json` in the package. Do not run `moon run echo-orm:build` while a Storybook is up.
- Before each commit: `pnpm format`, then commit by path.

## Review focus

1. A record that lacks a mapped path (an author with no institution, `orcid: null`): the field is left out, the row
   is still returned. Test in Task 3.
2. A page resumed after its last row (index = page length − 1) with no next cursor: the answer is empty and not
   truncated, never a repeat of the page. Test in Task 5.
3. A filter value that contains `,`, `|`, `!` or `:` (a name such as `Smith, J|R`): it cannot be spelled in an
   OpenAlex filter, so the predicate is not sent and the answer is marked truncated. Test in Task 2.
4. More than 100 keys in a by-key read or a reverse lookup: split into requests of 100, results concatenated in key
   order, and refused past 50 requests. Test in Task 5.
5. A response that is not JSON, or a 5xx: `SourceError`, with the status in the message; a 429 or a 403 whose body
   names a budget: `limited`, not an error. Test in Task 5.

---

### Task 1: Mapping and state additions

**Files:**

- Modify: `src/Mount.ts`, `src/SourceAdapter.ts`, `src/Row.ts`, `src/RowId.ts`, `src/sqlite/SqliteAdapter.ts`,
  `src/Federator.ts` (`emptyState`, `statesByMount`)
- Test: `src/Mount.test.ts`, `src/Row.test.ts`

**Interfaces:**

- Produces:
  - `IdStrategy.strip?: string`
  - on every `FieldMapping` variant except `const`: `filter?: string`, `search?: string`, `sort?: string`
  - on the `ref` variant: `many?: boolean`
  - `SourceState.state` gains `'limited'`; `SourceState.sourceOrder: boolean` (required)
  - `Mount.validateReadOnly(mount: Mount): Issue[]`
  - `Row.stripKey(mapping: Mount.TypeMapping, value: unknown): unknown`

- [ ] **Step 1: Write the failing tests**
  - `Mount.test.ts`: `validateReadOnly` returns one error at `types.0.writable` for a type with `writable: true`,
    one at `types.0.rowVersion` for a type with a `rowVersion`, one at `types.0.fields.1.writable` for a writable
    field, and `[]` for a mount with none of these.
  - `Row.test.ts`: `stripKey` with `strip: 'https://openalex.org/I'` turns `'https://openalex.org/I27837315'` into
    `'27837315'`, and returns a value without the prefix unchanged.
  - `Row.test.ts`: `toEchoJson` of a row whose `many` ref column holds `['11', '12']` gives an array of two refs, in
    that order; with `[]` the field is left out.
- [ ] **Step 2: Run them; expect failures on the missing exports.**
- [ ] **Step 3: Implement.** `Row.toKeyValue` applies `stripKey` before it reads an integer. `readRef` maps over the
      keys when `many` is set. `SqliteAdapter` and `Federator.emptyState` set `sourceOrder: false`;
      `statesByMount` ORs it, as it does `truncated`.
- [ ] **Step 4: Run the package's whole suite; expect it green, including `differential.test.ts`.**
- [ ] **Step 5: Commit** — `echo-orm: mapping fields for web API sources, a limited state`.

### Task 2: `ServiceProfile` and the OpenAlex profile

**Files:**

- Create: `src/http/ServiceProfile.ts`, `src/http/openalex.ts`
- Test: `src/http/openalex.test.ts`

**Interfaces:**

- Produces, in `ServiceProfile.ts`:

  ```ts
  export type Scalar = string | number | boolean;
  export type HttpFilter = {
    param: string;
    op: 'eq' | 'neq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'search';
    values: readonly Scalar[];
  };
  export type HttpOrder = { param: string; direction: 'asc' | 'desc' };
  /** Where a page starts: the first page, a cursor of the service, or a page number. */
  export type HttpPage = { kind: 'first' } | { kind: 'cursor'; cursor: string } | { kind: 'number'; page: number };
  export type HttpPlan = {
    collection: string;
    select: readonly string[];
    filters: readonly HttpFilter[];
    order: readonly HttpOrder[];
    page: HttpPage;
    pageSize: number;
  };
  export type HttpRecords = {
    records: readonly Record<string, unknown>[];
    /** Absent on the last page. */
    cursor?: string;
    total?: number;
  };
  export type ServiceProfile = {
    name: string;
    maxPageSize: number;
    maxKeys: number;
    maxOffset: number;
    /** Fails for a filter the service cannot spell. */
    request(baseUrl: string, plan: HttpPlan, key?: string): Result.Result<Request, SourceAdapter.UnsupportedQueryError>;
    /** The record at `id`'s own address. */
    requestOne(baseUrl: string, collection: string, id: string, select: readonly string[], key?: string): Request;
    /** `limited` when the service refused for rate or budget. */
    response(response: Response): Effect.Effect<HttpRecords | 'limited', SourceAdapter.SourceError>;
  };
  ```

- Produces, in `openalex.ts`: `export const profile: ServiceProfile` with `maxPageSize: 200`, `maxKeys: 100`,
  `maxOffset: 10_000`.

- [ ] **Step 1: Write the failing tests.** Each asserts the exact URL of `profile.request('https://api.openalex.org', plan)`:
  - filters `country_code eq US`, `works_count gt 100000`, order `works_count desc`, select `id,display_name`,
    page `first`, size 50 →
    `https://api.openalex.org/institutions?filter=country_code:US,works_count:>100000&sort=works_count:desc&select=id,display_name&per-page=50&cursor=*`
  - `in` with `['I1', 'I2']` → `openalex:I1|I2`; `neq` → `country_code:!US`; `search` on `display_name.search` →
    `display_name.search:michigan`.
  - page `{ kind: 'cursor', cursor: 'abc' }` → `cursor=abc`; `{ kind: 'number', page: 3 }` → `page=3` and no `cursor`.
  - `gte 2020` on an integer → `publication_year:>2019`; `gte` with a non-integer → the `Result` fails.
  - a value containing `,`, `|`, `!` or `:` → the `Result` fails [Review focus 3].
  - a `key` argument adds `api_key=<key>`.
  - `requestOne(base, 'institutions', 'I27837315', ['id'])` → `…/institutions/I27837315?select=id`.
  - `response`: a 200 body `{ meta: { count: 3, next_cursor: 'x' }, results: [{…}] }` → `{ records, cursor: 'x', total: 3 }`;
    `next_cursor: null` → no `cursor`; status 429 → `'limited'`; status 403 → `'limited'`; status 500 or a body
    that is not JSON → `SourceError` whose message holds the status.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement both files.** Build the URL with `URL` and `searchParams`, then replace the encoded
      `%3A`, `%2C`, `%7C`, `%3E`, `%3C`, `%21` and `%2A` back, so the tests' URLs match and the service reads them.
- [ ] **Step 4: Run; expect green.**
- [ ] **Step 5: Commit** — `echo-orm: the service profile interface and the OpenAlex profile`.

### Task 3: Records to rows

**Files:**

- Create: `src/http/record.ts`
- Test: `src/http/record.test.ts`

**Interfaces:**

- Consumes: `Row.SqlRow`, `Row.stripKey`, `Mount.TypeMapping`.
- Produces:
  - `selectOf(mapping: Mount.TypeMapping): string[]` — the distinct first segments of every path the mapping reads,
    the id columns first.
  - `toRow(mapping: Mount.TypeMapping, record: Record<string, unknown>): Row.SqlRow` — one entry per mapped path,
    keyed by the path as the mapping writes it.

- [ ] **Step 1: Write the failing tests**
  - `selectOf` of a mapping with id `id` and columns `display_name`, `last_known_institutions.0.id`, `ids.ror` →
    `['id', 'display_name', 'last_known_institutions', 'ids']`.
  - `toRow` reads `last_known_institutions.0.id` from a nested record; a path whose value is missing or `null`
    gives `null` [Review focus 1].
  - a `many` ref with path `authorships.*.author.id` gives an array of every author id, in order.
  - a path that names `__proto__` gives `null` (reuse `Mount.PROTOTYPE_SEGMENTS`).
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** `*` is allowed once in a path and only for a `many` ref.
- [ ] **Step 4: Run; expect green.**
- [ ] **Step 5: Commit** — `echo-orm: read a web API record as a row`.

### Task 4: The query AST to an `HttpPlan`

**Files:**

- Create: `src/http/compile.ts`
- Test: `src/http/compile.test.ts`

**Interfaces:**

- Consumes: `SourceAdapter.SourceQuery`, `HttpPlan`, `HttpFilter`, `selectOf`, `routing.filterMappings`.
- Produces:

  ```ts
  export type Compiled = {
    mapping: Mount.TypeMapping;
    /** `page` is `first`; the adapter sets it. */
    plan: HttpPlan;
    /** Sort paths, then the id column; `text` marks a sort on a string field. */
    order: readonly { path: string; direction: 'asc' | 'desc'; integer: boolean; text: boolean }[];
    limit: number;
    skip: number;
    /** A predicate was not sent, or `skip` passes the profile's `maxOffset`. */
    truncated: boolean;
    /** Rows are read by key and not by filter: the keys, as the service spells them. */
    keys?: readonly string[];
    /** A single ref whose reverse lookup must drop rows whose first key differs [F-15.9]. */
    firstKeyOf?: { path: string; keys: ReadonlySet<string> };
  };
  export const compile: (
    request: SourceAdapter.SourceQuery,
    profile: ServiceProfile,
  ) => Result.Result<Compiled, SourceAdapter.UnsupportedQueryError>;
  ```

- [ ] **Step 1: Write the failing tests**, each over a small OpenAlex mount declared in the test file (Task 5
      exports the full one):
  - `Filter.type(Organization, { status: … })`-style property filters: `eq`, `neq`, `in`, a `range`, `and` of two
    properties → one `HttpFilter` each, with the field's `filter` name.
  - a text search → `{ param: <field.search>, op: 'search' }`.
  - a property with no `filter` name, an `or` across two fields, a `not` of an `and` → no filter, `truncated: true`.
  - `orderBy(name)` → `order[0]` is `{ path: 'display_name', text: true }` and the plan's order uses the field's
    `sort` name; the id column is appended last with `integer: true`.
  - order on a field with no `sort` name → the `Result` fails with `UnsupportedQueryError` [F-15.4].
  - `Filter.id(a, b)` and `constrain.keys` with no `field` → `keys` holds the stripped prefix put back (`I27837315`).
  - `constrain` with `field: 'organization'` (a single ref) → an `in` filter on that field's `filter` name, and
    `firstKeyOf` set; with a `many` ref → the filter, and no `firstKeyOf`.
  - `skip(20_000)` → `truncated: true`.
  - a reference traversal or an incoming-references clause inside the query → `UnsupportedQueryError` (the federator
    turns both into `constrain` for a hop across sources; a join inside one web API is not planned).
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement.** Walk the same clause and filter cases as `sqlite/compile.ts` (`compileSelection`,
      `compileFilter`, `compileProperty`); return `Result`, never throw.
- [ ] **Step 4: Run; expect green.**
- [ ] **Step 5: Commit** — `echo-orm: compile a query to a web API plan`.

### Task 5: The in-process service and `HttpAdapter`

**Files:**

- Create: `src/testing/openalex.ts`, `src/http/HttpAdapter.ts`
- Modify: `src/index.ts` (add `export * as HttpAdapter from './http/HttpAdapter.ts';` and
  `export * as ServiceProfile from './http/ServiceProfile.ts';`), `src/testing/index.ts`
- Test: `src/http/HttpAdapter.test.ts`

**Interfaces:**

- Produces, in `testing/openalex.ts`:

  ```ts
  export type OpenAlexSize = { institutions: number; authors: number; works: number };
  export type OpenAlexService = {
    fetch: (request: Request) => Promise<Response>;
    /** Every request served, as its path and query. */
    requests: string[];
    /** From the next request on, answer with this status. */
    refuse(status: number | undefined): void;
  };
  export const makeOpenAlexService: (size: OpenAlexSize) => OpenAlexService;
  export const openAlexMount: Mount.Mount; // name 'openalex', source 'openalex', tag 3
  export class Work … // com.example.type.work 0.1.0: title, year, citations, authors: Ref<Person>[]
  ```

  The service answers `filter` (`:`, `!`, `|`, `>`, `<`, `.search` as a case-insensitive substring), `sort`,
  `select`, `per-page` (400 above 200), `cursor` (`*`, then an opaque token), `page` (400 past 10,000 records),
  `/<collection>/<id>`, and `meta.count`. An unknown filter, sort or select name is a 400 whose message lists the
  valid names. Ids look like the real ones: `https://openalex.org/I<n>`, `A<n>`, `W<n>`. Rows come from
  `@dxos/random` with a fixed seed. Author `n` has institutions `[n % institutions, (n + 1) % institutions]`;
  every tenth author has none.

  `openAlexMount` maps `institutions` → `Organization` (name ← `display_name` with `filter: 'display_name'`,
  `search: 'display_name.search'`, `sort: 'display_name'`; website ← `homepage_url`), `authors` → `Person`
  (fullName ← `display_name`; `organization` ← ref `last_known_institutions.0.id`, `filter:
  'last_known_institutions.id'`), `works` → `Work` (`authors` ← `many` ref `authorships.*.author.id`, `filter:
  'author.id'`). Ids are `integer` with `strip` set to the collection's prefix.

- Produces, in `HttpAdapter.ts`:

  ```ts
  export type HttpAdapterOptions = {
    baseUrl: string;
    profile: ServiceProfile.ServiceProfile;
    fetch: (request: Request) => Promise<Response>;
    key?: string;
  };
  export const make: (options: HttpAdapterOptions) => SourceAdapter.SourceAdapter;
  ```

- [ ] **Step 1: Write the failing tests** (`it.effect`, the adapter over `makeOpenAlexService`):
  - T-13: organizations filtered by country, ordered by works count descending, limit 50 → `service.requests` has
    one entry, it holds `select=` with mapped fields only, and 50 objects come back in order. `state.sourceOrder` is
    false; with `orderBy(name)` it is true [F-15.18].
  - a position is `[...sort values, key, 'c:<cursor>' , index]`; `order` describes only the first values.
  - walking with `after` in steps of 30 over 250 organizations returns each exactly once [F-15.5]; the request for
    step two repeats the first page's cursor.
  - resuming after the last row of the last page returns no rows and `truncated: false` [Review focus 2].
  - `skip(40)` uses `page=` requests; positions carry `'p:<n>'`; `skip` past 10,000 → `truncated: true` [F-15.6].
  - one id → one request to `/institutions/I<n>`; 250 ids → three `filter=openalex:` requests; the objects come back
    in the order of the ids [F-15.7, Review focus 4]. 5,100 ids → `UnsupportedQueryError` naming the limit of 50.
  - T-16: `constrain: { field: 'organization', keys: [[7n]] }` over people → the request holds
    `last_known_institutions.id:I7`, and no returned person has another first institution [F-15.8, F-15.9].
  - `service.refuse(429)` → the answer has no rows and `state.state` is `'limited'`; `refuse(500)` → `SourceError`
    [F-15.11, Review focus 5].
  - `mutate` fails with `NotSupportedError`; `introspect` returns one table per collection the service lists.
- [ ] **Step 2: Run; expect failures.**
- [ ] **Step 3: Implement the service, then the adapter.** In the adapter: compile; choose by-key or list; for a list
      loop pages until `limit` rows are kept or no cursor is left, dropping the rows up to `after`'s index on the
      first page; count requests and fail past 50; flatten with `toRow`; build objects with `Row.toEchoJson`; stop
      at `Limits.MAX_PAGE_BYTES` as `SqliteAdapter` does. `fetch` is called in one place, inside `Effect.tryPromise`.
- [ ] **Step 4: Run the file, then the whole suite; expect green.**
- [ ] **Step 5: Commit** — `echo-orm: HttpAdapter and an in-process OpenAlex service for tests`.

### Task 6: Through the federator

**Files:**

- Modify: `src/Federator.ts` (`fitsOrder`, `MissingState`, `toPage`)
- Test: `src/http/federation.test.ts`

**Interfaces:**

- Consumes: `Federator.make`, `HttpAdapter.make`, `makeOpenAlexService`, `openAlexMount`, `makeSources`, `crmMount`.
- Produces: `fitsOrder` accepts a position longer than `order`; `MissingState` gains `'limited'`.

- [ ] **Step 1: Write the failing tests**
  - T-14: a federator over `openAlexMount` alone; three pages of 50 organizations by cursor equal the first 150 of
    the unpaged query, with no id twice.
  - two mounts that both map `Organization` (`crmMount` and `openAlexMount`), ordered by a number field both map:
    pages merge in order, and each page's cursor continues both sources.
  - the same two mounts ordered by name: every row of both sources appears exactly once across the pages, and the
    OpenAlex `SourceState` has `sourceOrder: true` [F-15.18]. Do not assert the merged order.
  - the service refuses with 429 on the first page: the page holds the `crm` rows and names `openalex` as `limited`;
    refused on a later page: the page is empty and returns the same cursor [F-8.6, F-8.7].
  - a hop across sources: people of `crm` organizations is unchanged; `Work` → its authors resolves by key batches.
- [ ] **Step 2: Run; expect failures in `fitsOrder` (the cursor is refused) and on `limited`.**
- [ ] **Step 3: Implement.** `fitsOrder` compares `position.length >= order.length`. Treat `limited` wherever
      `failed` is treated.
- [ ] **Step 4: Run the whole suite; expect green.**
- [ ] **Step 5: Commit** — `echo-orm: federate a web API source with SQL sources`.

### Task 7: The mount probe and recorded responses

**Files:**

- Modify: `src/http/HttpAdapter.ts`
- Create: `src/testing/openalex-records/institutions.json`, `authors.json`, `works.json`
- Test: `src/http/HttpAdapter.test.ts`, `src/http/openalex.test.ts`

**Interfaces:**

- Produces: `HttpAdapter.check(options: HttpAdapterOptions, mount: Mount.Mount): Effect.Effect<Mount.Issue[], SourceAdapter.SourceError>`
  — `Mount.validateReadOnly`, then one request per collection with `per-page=1` and every select, filter, search and
  sort name the mapping uses; a 400 becomes an error `Issue` at the type's path, with the service's message.

- [ ] **Step 1: Write the failing tests**
  - `check` of `openAlexMount` against the in-process service → `[]`, and one request per collection.
  - with a field whose `sort` is `nosuch` → one error at `types.0`, whose message names `nosuch`.
  - with `writable: true` on a type → the read-only issue, and no request is sent.
- [ ] **Step 2: Record the live responses, by hand, once** (three requests; this is the only network use):

  ```bash
  curl -s 'https://api.openalex.org/institutions?per-page=2&cursor=*' -o src/testing/openalex-records/institutions.json
  ```

  and the same for `authors` and `works`. Then send one request with `filter=publication_year:>2019` and one with a
  `search` filter, and confirm both return 200: the `gte` spelling of Task 2 is not yet checked against the live
  service. If either is refused, correct the profile and its test in this task.
- [ ] **Step 3: Write the failing test** in `openalex.test.ts`: `profile.response` of each recorded body returns two
      records and a cursor, and `toRow` with `openAlexMount`'s mapping gives a non-null id, name and (for authors)
      organization key for each.
- [ ] **Step 4: Implement `check`; run the whole suite and `npx tsc --noEmit -p tsconfig.json`; expect both clean.**
- [ ] **Step 5: Commit** — `echo-orm: check a web API mount against its service; recorded OpenAlex records`.

---

## After the last task

Update `.agents/projects/echo-orm/TASKS.md` phase 8: check off the six build tasks, leave the story open.
