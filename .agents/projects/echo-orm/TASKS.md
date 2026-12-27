# ECHO ORM — Tasks

_Resume: phase 2, the client read path; start with `MountQuerySource`. Uncommitted: none. Last: phase 1 done, with the differential suite and the README of `@dxos/echo-orm`._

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
- [ ] **Choose a public dataset for the fixture** — SPEC.mdl Q-2, awaiting the user.
- [ ] **Decide how the UI shows write state and the stale flag** — SPEC.mdl Q-1.
- [ ] **Decide whether a versionless table may be written by comparing old values** — SPEC.mdl Q-3.
- [ ] **Decide whether a tagged row is pinned in the row cache** — SPEC.mdl Q-4.
- [ ] **Decide how a developer adds a Source to EDGE** — SPEC.mdl Q-5.
- [ ] **Decide how a Source is secured** — SPEC.mdl Q-6 (how EDGE proves itself to a Source), Q-7 (changing and withdrawing the secret), Q-8 (where EDGE keeps it), Q-9 (which addresses a Source may name).
- [ ] **Design a second kind of adapter that maps a virtual ERD onto web API calls** — for example `Organization`, `Project` and `Person` served from GitHub and npm through OpenAPI requests. `SourceAdapter` already takes the query AST and the mapping, not SQL, so an adapter need not be a database; the mapping would name operations and response paths where it now names tables and columns. Open points: paging by the API's own cursors, rate limits, and which predicates an API can push down.
- [x] **Phase 1: read-only federator** — plan in `.agents/superpowers/plans/2026-12-27-echo-orm-phase-1.md` (11 tasks).
- [x] **User approves the fill-ins for paging and annotations** — SPEC.mdl D-45.
- [x] **Third spike: stars and labels, paging, keyboard list, masonry, `@dxos/random` names** — findings in DESIGN.md.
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
- [ ] **Report duplicate tables and colliding tags** — two types over one table, two mounts with one tag, two tables with one table tag.

Known differences from ECHO, each pinned by a `fails` test in `src/differential.test.ts`:

- [ ] **Compare values of one type only** — a number column matches a numeric string, and a text column sorts above every number.
- [ ] **Compare a time column with text that is no time**
- [ ] **Search the literals of enums and the ISO form of times**
- [ ] **Ignore case outside ASCII in text search**

The other differences are by design and are listed under Limits in the package README.

## Phase 2: client read path

- [ ] **`MountQuerySource`** — read `docs/SYNC_QUERIES.md` §3.2 first.
- [ ] **`MountLoadBackend` and the routing change in `hypergraph.ts`**
- [ ] **Runtime types from a mapping**
- [ ] **In-process `MountService` for tests; a story showing mapped rows in `useQuery`**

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

## Phase 7: performance

- [ ] **`pnpm perf` scenario over a 1 M row fixture**
- [ ] **Scan detection and limit reporting**
- [ ] **Page by a `hash` or `column` key from an index** — the key is cast to text, so SQLite sorts the table.
- [ ] **Filter by a composite key from an index**
- [ ] **Sort by a ref to an integer id, and by a column with a non-binary collation, from an index**
- [ ] **Read the anchor of a cross-source hop once per walk** — every page reads it again.
