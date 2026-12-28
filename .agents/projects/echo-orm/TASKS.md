# ECHO ORM — Tasks

_Resume: phase 2, the client read path; start with the "Do these first" items. Uncommitted: none. Last: phase 1 done and reviewed; the `stories-orm` stories run on `@dxos/echo-orm`._

Spec and decisions: [SPEC.mdl](./SPEC.mdl). Notes, costs and spike findings: [DESIGN.md](./DESIGN.md).

## Phase 0: design

Agree the design before any code.

### Tasks

- [x] **Clarify goals with the user** — nine decisions recorded in DESIGN.md.
- [x] **Write DESIGN.md** — architecture, data model, protocol, performance limits, test strategy.
- [x] **Spike: storybook demo in `packages/stories/stories-orm`** — throwaway; findings in DESIGN.md. Keeping any of it is a new decision.
- [x] **User approves DESIGN.md** — approved 2026-12-27 with decisions 10 to 12.
- [x] **Spike: reads through `space.db`** — query seam works unchanged; load seam needs `registerFallbackLoadBackend`. Findings in DESIGN.md.
- [x] **Check the Cloudflare limits marked (p) against current documentation** — checked 2026-12-27; table updated.
- [x] **Resolve whether `@effect/sql-d1` exists at the pinned Effect version** — 4.1.5 matches; needs a `@cloudflare/workers-types` bump.
- [ ] **Confirm why a replicated object that refs a mapped row is missing from `referencedBy`**
- [x] **Choose a public dataset** — OpenAlex, reached through the virtual adapter (SPEC.mdl D-53, answers Q-2).
- [ ] **Decide how the UI shows write state and the stale flag** — SPEC.mdl Q-1.
- [ ] **Decide whether a versionless table may be written by comparing old values** — SPEC.mdl Q-3.
- [ ] **Decide whether a tagged row is pinned in the row cache** — SPEC.mdl Q-4.
- [x] **Decide how a developer adds a Source to EDGE** — own worker (SPEC.mdl D-52, answers Q-5).
- [x] **Decide how a Source is secured** — signed requests (D-57), a current and a next secret (D-58), the secret encrypted in its own store (D-59), public addresses only (D-60).
- [x] **Design the virtual adapter that maps ECHO queries onto OpenAPI calls** — SPEC.mdl F-15, D-67 to D-73; Q-10 is open. Earlier note: (SPEC.mdl D-51: external datasets are not copied into SQL) — for example `Organization`, `Project` and `Person` served from GitHub and npm through OpenAPI requests. `SourceAdapter` already takes the query AST and the mapping, not SQL, so an adapter need not be a database; the mapping would name operations and response paths where it now names tables and columns. Open points: paging by the API's own cursors, rate limits, and which predicates an API can push down.
- [x] **Phase 1: read-only federator** — plan in `.agents/superpowers/plans/2026-12-27-echo-orm-phase-1.md` (11 tasks).
- [x] **User approves the fill-ins for paging and annotations** — SPEC.mdl D-45.
- [x] **Third spike: stars and labels, paging, keyboard list, masonry, `@dxos/random` names** — findings in DESIGN.md.
- [x] **Run the `stories-orm` stories on `@dxos/echo-orm`** — the spike's fixture, mapping and compiler are deleted; a thin in-process bridge in `stories-orm/src/orm` hands `space.db` queries to `Federator`. The detail pane lists orders from the second database.
- [x] **User approves the decisions made after approval** — SPEC.mdl D-39.
- [x] **Address dmaretskyi's review of the protocol** — two verbs, compute `Service` contract, adapter-owned SQL, read-only Mount record; SPEC.mdl D-30 to D-38.

## Phase 1: read-only federator

A new private package `@dxos/echo-orm` that answers ECHO queries from foreign SQLite databases, with no
client change.

Done: `@dxos/echo-orm` answers typed queries, id lookups and one cross-source hop over SQLite mounts, a page at a time by cursor.

### Tasks

- [x] **Create the package** — `private: true`, a `slice` from `.config/slices.yml`.
- [x] **Define `Mount`, `TypeMapping`, `FieldMapping`, `IdStrategy` schemas and mapping validation**
- [x] **Build the fixture** — `crm` and `sales` SQLite databases and a row generator.
- [x] **Write the SQL compiler** — AST plus mapping to one statement per mount; sqlite dialect.
- [x] **Write the federator** — route, push down, cross-source hop, merge, keyset cursors, limits.
- [x] **Implement the three id strategies**
- [x] **Federator tests and differential tests against replicated ECHO objects**

### Defects to fix later

Traversals the federator refuses:

- [ ] **A second traversal after a cross-source hop** — order to contact to organization.
- [ ] **A second traversal after an anchor with a `limit` that several mounts hold**
- [ ] **A cross-source `referencedBy(T)` with no property when two ref fields of `T` fit**

`Mount.validate`:

- [ ] **Check the type of key columns** — `integer` needs an integer column, `hash` and `column` a text one; the catalog already holds the declared types, and `validate` does not read them.
- [ ] **Report duplicate tables and colliding tags** — two types over one table, two mounts with one tag, two tables with one table tag. Colliding tags block phase 3: an aliased id would write the wrong row.
- [ ] **Reject overlapping field paths** — `emails` and `emails.0.value` in one type pass.
- [ ] **List views in the catalog** — `introspect` reads tables only, so a mount over a view does not validate.

Known differences from ECHO, each pinned by a `defect:` test in `src/differential.test.ts`:

- [ ] **Compare a time column with text that is no time**
- [ ] **Search the ISO form of times**
- [ ] **Ignore case outside ASCII in text search**

Filters, not pinned by a test:

- [ ] **Match null and undefined in `Filter.in`** — both are dropped from the list.
- [ ] **Search the values of a JSON column** — text search matches the raw JSON text, with its keys and punctuation.
- [ ] **Filter by id under a `NOCASE` key column** — the filter uses the column's collation, so it matches a key in the wrong case.
- [ ] **Compare a time only with ISO text** — `Date.parse` accepts other forms.

Ids and refs:

- [ ] **Read a `Date` in a hash key independently of the locale** — `Row` uses `String(value)`; fix with the first adapter that is not SQLite.
- [ ] **Report a cross-mount ref to a type with a multi-column id** — the ref is omitted, and `Mount.validate` raises no issue.
- [ ] **Follow a `column` id whose row moves to another table** — the stored entry skips the probe, so the id resolves to the old table for ever.

Cursor:

- [ ] **Name a leg that is absent from the cursor in `sources`** — a type mapped after the first page leaves no trace.
- [ ] **Hash a query independently of the key order of its AST** — the same query with its keys in another order refuses the cursor.
- [ ] **Page over an `integer` key stored as `REAL`** — the next page breaks.

The other differences are by design and are listed under Limits in the package README.

## Phase 2: client read path

Do these first:

- [ ] **Tell a full last page from a cut one** — a source that returns exactly the limit is reported as `truncated` with a `next` that yields an empty page (SPEC.mdl D-55); ask each source for one row more.
- [ ] **Replace the story's bridge** — it passes the page cursor beside the query, because an ECHO query carries none; replicated objects sort before all mapped rows; a query the federator refuses rejects `db.query`; the federator reports no matched total or plan.
- [ ] **Correct two spec lines** — in SPEC.mdl, `PageCursor.missing` also holds `anchor:mount/table` and `probe:mount/table` keys, and F-4.7 should say each mounted table, not each source, costs one keyset read.
- [ ] **Clone `const` values in `Row`** — a `const` field's object is returned by reference, so a column field under it writes into the mapping.
- [ ] **Split `Federator.ts` and `compile.ts`** — cursor codec, planning and merge; joins and filters.
- [ ] **Pin the layout of a hash id to a literal in a test** — ids persist in refs, so the layout cannot change after this phase.
- [ ] **Consider returning keys, versions and ref targets from the adapter** — the federator reads raw SQL rows through `Row.keyOf`, `Row.versionOf`, `Row.refTargetOf` and the `__key<n>` alias, so the web API adapter of phase 0 would have to fake rows.
- [ ] **Give `rows` one meaning** — `QueryAnswer.rows` is ECHO JSON, and `SourceAnswer.rows` is SQL rows.

Then:

- [ ] **Back off or bound the retries of a failed page** — a source that stays down after the first page returns the same cursor for ever.
- [ ] **`MountQuerySource`** — read `docs/SYNC_QUERIES.md` §3.2 first.
- [ ] **`MountLoadBackend` and the routing change in `hypergraph.ts`**
- [ ] **Runtime types from a mapping**
- [ ] **In-process `MountService` for tests; a story showing mapped rows in `useQuery`**
- [ ] **Traverse a relation from a mapped row by id** — SPEC.mdl F-14.4. The host's query executor selects by id only what the space holds, so `Query.select(Filter.id(rowId)).targetOf(R)` returns nothing; the story finds a row's notes by reading every `HasSubject` relation. It needs an anchor by address in the query AST; see question 6 of the echo-fk plan.
- [x] **A relation that ends on a mapped row survives a fresh load of the space** — done by the `echo-fk` address: the relation survives a fresh load and reaches a second peer, and `mount.test.ts` passes.
- [x] **Store a ref to a mapped row as an `echo-fk` address** — `echo-fk:<space>:<mount>:<id>`, the row's foreign key as a URI ([D-86] to [D-93]). Needs the scheme in `@dxos/keys`, ref encoding and the resolver, and the foreign key changed to `{ source: <mount>, id: <table>/<key> }`. Fixes the item above; verified against the reverse-ref index by `index-core`'s `entity-meta-index.test.ts` and `echo-host`'s `compile.test.ts`.
- [ ] **Traverse a relation from mapped rows selected by a filter** — F-14.5. It needs an anchor by address in the query AST; see question 6 of the echo-fk plan.
- [ ] **Pin a row that a relation ends on** — F-14.6.
- [x] **An `echo-client` test for a relation whose endpoint carries its own address** — covered by `echo-client`'s `hypergraph-address-load.test.ts` and by `stories-orm`.

## Phase 3: writes

- [ ] **`RowObjectCore`** — field patch with a version, modelled on `feed-object-core.ts`.
- [ ] **`patch`, `create`, `remove`, write state, typed errors**
- [ ] **Change notices over `watch`**

## Phase 4: cache and offline

- [ ] **Row and result cache tables (migration)**
- [ ] **Stale flag, partial fan-out results, offline answers**

## Phase 5: typed objects

- [ ] **Static type validation and binding to existing types**
- [ ] **`introspect` and `codegen` tools**

## Phase 6: EDGE

- [ ] **Host the federator in `dxos/edge`; D1 and DO adapters; admin calls; auth**
- [ ] **Adapter contract tests under workerd**
- [ ] **Bind the values of `Filter.in` as one parameter** — a field that is not an enum binds one per value, and a Durable Object allows 100. Nothing reads `SourceAdapter.limits()`.

## Phase 7: performance

- [ ] **`pnpm perf` scenario over a 1 M row fixture**
- [ ] **Scan detection and limit reporting** — `SourceState.scan` is always `false`, which states as fact what is not known.
- [ ] **Refuse a plan of more than 50 database calls** — SPEC.mdl F-9.4.
- [ ] **Page by a `hash` or `column` key from an index** — the key is cast to text, so SQLite sorts the table.
- [ ] **Filter by a composite key from an index**
- [ ] **Sort by a ref to an integer id, and by a column with a non-binary collation, from an index**
- [ ] **Read the anchor of a cross-source hop once per walk** — every page reads it again.

## Phase 8: web API sources

SPEC.mdl F-15. Read-only; OpenAlex is the first service.
Plan: `.agents/superpowers/plans/2026-12-27-echo-orm-phase-8.md` (7 tasks); the story is not in it.

### Tasks

- [x] **Answer Q-10** — merge as given (SPEC.mdl D-74, F-15.18).
- [x] **User approves D-67 to D-73** — SPEC.mdl D-75.
- [x] **`HttpAdapter` and the `ServiceProfile` interface** in `echo-orm` — requests from the query AST and the mapping (F-15.1 to F-15.4), by key and by ref (F-15.7 to F-15.9), `limited` (F-15.11).
- [x] **Positions that carry a page cursor and an index** — the federator compares only the values `order` describes (F-15.5); check `Federator` and `Mounts.page` hold that.
- [x] **The OpenAlex profile and its mapping** — institutions, authors, works; ids strip `https://openalex.org/<letter>`.
- [x] **An in-process OpenAlex service for tests** — fixture rows; filter, order, cursor, key and count parameters; the read part of the contract suite runs on it (F-15.16, T-13 to T-16).
- [x] **Recorded responses of the live service** — one per collection, to fix the record shapes.
- [x] **Mount validation against the live service** (F-15.15).
- [x] **An `OpenAlex` story in `stories-orm`** — the service allows any origin, so the story can call it from the browser; paging past the first page needs a free API key, held in `.secrets/`. Done: `OpenAlex` (live, no key) and `OpenAlex (fixture)`, with publications, stars, labels and a PDF view.
- [x] **A research demo: the assistant reads OpenAlex through the mount** — done as the `Default` (real model, public OpenAlex) and `Research Test` (scripted model, fixture) stories in `stories-orm`. OpenAlex is mounted into the story's space and the assistant uses a research skill with four tools (`searchPublications`, `findAuthors`, `findInstitutions`, `getPublication`); the generic database tool has no year, citation or order filters, so the skill is specific to the dataset, where this item first asked for none. A truncated or limited answer reaches the model as `truncated` with notes, and a source that does not answer as a typed failure.
- [ ] **A generic source browser article** — design an article that reads the types and the refs between them from a
  mount and presents the search and filter UI of the stories (lists, predicate search, stars, detail), adapted to
  whatever source is mounted; nothing in it names OpenAlex or the sales fixture.
  The design, as given: a Finder-like interface of columns of cards, each card with a separate row per ref; each column
  has a header with a type picker and a search filter; the item or items selected in one column are the context of the
  next; selecting a ref row shows its target or targets in the next column; the type picker lists the types of the
  relations for which the column to the left is a source or a target.
  - [ ] The card, drawn from an object's schema and refs, with a story (in `plugin-explorer`).
  - [ ] The columns, the header's type picker and search filter.
- [ ] **An OpenAlex plugin** — a Composer plugin that mounts OpenAlex, with the browser article above and search, and
  that the assistant can use (the research demo above is its story).
- [x] **A publication search story** — a predicate search box (`foo organization:google author:bob`, `has:star`) over
  works, with a generic CodeMirror completion extension and a parser.
- [x] **Run the `echo-fk` plan** — `.agents/superpowers/plans/2026-12-28-echo-orm-echo-fk.md`, 14 tasks; nine spec gaps
  are listed at its top with the assumption made for each. Done: mapped rows carry `echo-fk` addresses, and a relation
  to one survives a reload.
- [ ] **A mapped row as a parent is stored as an `echo:` id** — the children are withheld.
- [ ] **The inbox contact index and `getContact` in `react-ui-card` are typed `EID`** — both skip mapped contacts.
- [ ] **Two plugins read only `echo:` ids** — `plugin-code` `operations/spec/util.ts:27` throws for a mapped Task;
      `plugin-preview` `link-resolver.ts:21` matches `EID` only.
- [ ] **An explicit load of the earlier `echo:` form still reaches the row** — by a query for its id.
- [x] **The assistant's `RefFromLLM` throws on an `echo-fk` address** — done: a tool's ref parameter takes the address. The text that tells the model the accepted forms is unchanged, because recorded LLM fixtures match on it; it also lists `dxn:`, which the parser has never accepted.
- [ ] **Tell the model that a ref parameter takes an `echo-fk` address** — one line in the shared description in `assistant/src/util/artifact.ts`, with the recorded fixtures of `agent-runtime`, `assistant-toolkit` and `plugin-agent` regenerated.
- [ ] **Research skill: an `organization:` search whose only matching institution cannot be read says "no author found"** with no `truncated`; `findAuthors` and `findInstitutions` report unreadable rows as `truncated` with no note.
- [ ] **Research stories under `test-storybook`** — not run yet.
- [ ] **`VITE_OPENALEX_API_KEY` must not be set for a published Storybook build** — Vite inlines it into the bundle.
- [ ] **Two callers throw for a mapped object** — `app-toolkit` `GraphPath.getObjectPathFromObject` and `plugin-code/capabilities/migrations.ts:309`.
- [ ] **Editor object links, assistant mentions and navigation resolvers skip mapped objects.**
- [ ] **A mapped member cannot be removed** — `ContainerModel` and `Task.refEntityId`.
- [ ] **Order by a ref differs by adapter** — SQL orders by key, a web API refuses, ECHO ties, so a limit returns other rows, unflagged; refusing in SQL is a spec decision.
- [ ] **SQL `skip` counts a row whose key has no address** and does not flag the answer.
- [ ] **`in` with text accepts the legacy `echo:/<id>` and lower-case integer ids** when no space id is set.
- [ ] **A backend replace can resolve an awaiting `wait()` to undefined** — `echo-client`.
- [ ] **Reads of dangling addresses are never released** — `echo-client`.
- [ ] **Refs already read are not told when a backend is unregistered** — `echo-client`.
- [ ] **An integer codec** — a `number` field cannot say it holds integers, so `year >= 2020` over a web API returns a cut answer (an inclusive bound is exact only for integers).
- [ ] **Ask the fallback backend after an empty feed search** — when a space has a known feed, a cold mapped-row load starts feed polling and never reaches the fallback; a change to Hypergraph's load flow, for the echo-client maintainer (PR #14947 review thread). An `echo-fk` ref does not take that path.
- [ ] **A rebuilt story fixture needs a new identity** — it reuses numeric keys, so a saved note or label can attach to a different generated person; put the fixture's seed and size in the mount identity.
- [ ] **A hop inside one web API mount** — a traversal from `Work` to its authors within the single OpenAlex mount is refused as unsupported; the research demo needs it.
- [ ] **A resumed page that spends 50 requests with no match** ends the walk with a refusal that blames the cursor; give it its own reason, or let the walk go on.
- [ ] **Where OpenAlex puts nulls in an ascending sort** is not checked live; if last, a service-ordered page disagrees with its positions.
- [ ] **Not checked against the live service** — a quoted value after `!`, quoted dates, a changed `per-page` along one cursor (needs a key), the answer to an invalid key, and `redirect: 'manual'` on Workers.
- [ ] **A one-shot query can receive another caller's page** in the story's mount bridge — the page cursor and limit sit in a slot keyed by query shape, not by execution (PR #14947 review).
- [ ] **A reference held across a mount replacement** stays unavailable when the outgoing backend reports a miss after the successor registered (PR #14947 review).
- [ ] **Codec grammar on D1 and Durable Objects** — the strict grammar shared by rows and SQL was run on local SQLite only.
- [ ] **Text keys of a web API ref are not re-checked for case** — a service that ignores case returns the row keyed `01jaaa…` for the key `01JAAA…`, unmarked; fix before a text-keyed web API mount ships (OpenAlex keys are integers).
- [ ] **Text `neq` over a web API is always marked truncated** — a loose service under-matches it; the exact alternative is to not send it and filter in the adapter.
- [ ] **No `total` beside a text filter, against scenario T-13** — the adapter may drop rows the service counted; a profile could declare which parameters match exactly.
- [ ] **A multi-source walk loses `total` once one source has ended** — keeping it needs a place in the page cursor.
- [ ] **A reverse lookup of more than 100 keys resumes by batch number** — a key set that changes between pages can lose or repeat rows unmarked; put a fingerprint of the key set in the page token.
- [x] **A fallback backend registered from inside a listener** during a replacement or an unregister can leave loads waiting on, or skipped past, the wrong backend; a synchronous answer can also leave an entry in the fallback-load table (PR #14947 re-review, `hypergraph.ts`). Fixed with the per-invocation token.
- [ ] **A ref target is resolved to the first mount that maps its type** — another source's keys can be sent to a web API as filter values; decide whether a mount may name the source of a ref target.
- [ ] **Hash ids changed with the composite-key encoding** — stars, notes and id-store rows saved for hash-id rows in an existing space are orphaned; no migration.
- [ ] **Smaller gaps from the whole-branch review** — an id equal to its `strip` prefix reads as row 0; a SQL mount may declare `many` unchecked; a `*` path shared by a `many` ref and another field; text with a zero byte in a SQL column with no codec; `SPEC.mdl` cursor `missing` lacks `limited` and F-5.1 should cover bare ids only (spec owner).
- [ ] **A mapped row is not checked against its ECHO type in `echo-orm`** — the stories drop a row that does not fit (a live `website` with `#`) and count it; decide whether the federator should do this for every caller.
- [ ] **The OpenAlex test mount has no institution filter on works** — the stories list the works of the first 50 people of an organization instead; add the filter to list an organization's works exactly.
- [ ] **A publication's PDF is a plain `iframe`** — `Media.Player` shows no PDF and plugin-file's `Preview` is not exported; most publishers refuse framing, so a link opens it in a new tab.
- [ ] **A replicated person is missing from his organization's people list** in `Mounted` ("Aaron Replicated"); present before the latency change.
- [x] **A ref operand qualified with the mount's own space is cut** — done: with a `spaceId` such an operand is an address, and any other form matches no row and is not cut.

- [ ] **plugin-openalex's rows need the plugin** — the mount follows a `Connection` stored in the space, so every member with the plugin sees the rows; a member without it does not, and a stored ref to a mapped row does not resolve for them. The API key replicates with the space; a secret kept server-side needs the EDGE worker (Q-5).
- [ ] **The OpenAlex mapping exists twice** — `OpenAlexMount.mount` in plugin-openalex and `openAlexMount` in `@dxos/echo-orm/testing`, which the adapter's tests use and which cannot import a plugin; a test in the plugin keeps them equal but for the typename of `Publication`.
- [ ] **The projection and mount tests are still in `stories-orm`** — `Projection` and `ProjectionMount` moved to `@dxos/echo-orm`, and their tests stayed with the fixtures they use.
