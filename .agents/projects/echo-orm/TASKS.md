# ECHO ORM — Tasks

_Resume: write the phase 1 implementation plan (superpowers:writing-plans). Uncommitted: none. Last: design approved; second spike mounts the projection into `space.db`._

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
- [ ] **Design a second kind of adapter that maps a virtual ERD onto web API calls** — for example `Organization`, `Project` and `Person` served from GitHub and npm through OpenAPI requests. `SourceAdapter` already takes the query AST and the mapping, not SQL, so an adapter need not be a database; the mapping would name operations and response paths where it now names tables and columns. Open points: paging by the API's own cursors, rate limits, and which predicates an API can push down.
- [ ] **Phase 1: read-only federator** — plan in `.agents/superpowers/plans/2026-12-27-echo-orm-phase-1.md` (11 tasks); not started.
- [x] **User approves the fill-ins for paging and annotations** — SPEC.mdl D-45.
- [x] **Third spike: stars and labels, paging, keyboard list, masonry, `@dxos/random` names** — findings in DESIGN.md.
- [x] **User approves the decisions made after approval** — SPEC.mdl D-39.
- [x] **Address dmaretskyi's review of the protocol** — two verbs, compute `Service` contract, adapter-owned SQL, read-only Mount record; SPEC.mdl D-30 to D-38.

## Phase 1: read-only federator

A new private package `@dxos/echo-orm` that answers ECHO queries from foreign SQLite databases, with no
client change.

### Tasks

- [ ] **Create the package** — `private: true`, a `slice` from `.config/slices.yml`.
- [ ] **Define `Mount`, `TypeMapping`, `FieldMapping`, `IdStrategy` schemas and mapping validation**
- [ ] **Build the fixture** — `crm` and `sales` SQLite databases and a row generator.
- [ ] **Write the SQL compiler** — AST plus mapping to one statement per mount; sqlite dialect.
- [ ] **Write the federator** — route, push down, cross-source hop, merge, keyset cursors, limits.
- [ ] **Implement the three id strategies**
- [ ] **Federator tests and differential tests against replicated ECHO objects**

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
