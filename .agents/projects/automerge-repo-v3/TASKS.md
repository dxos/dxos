# automerge-repo v3 — Tasks

## Phase 1: Baseline

Numbers on today's versions, before any dependency changes, so the migration is judged by a difference.

### Tasks

- [ ] **Build dxos and set up the local edge stack**
- [ ] **Run bladerunner `edgeJoinLatency` ×3 against the local stack** — save `summary.md` per run.

## Phase 2: dxos

### Tasks

- [ ] **Bump the catalog** — `automerge-repo` 3.0.0-beta.1, add `automerge-repo-subduction`, swap
      `automerge-subduction` for `@automerge/subduction` 0.29; drop v2 patches and v2 adapter packages.
- [ ] **`SqliteSubductionStorage` + key-layout migration** (D-3, D-6).
- [ ] **`EchoSubductionNetwork` transport bridge** — port the v2 patch's transport fixes.
- [ ] **Sync policy** from the share predicates.
- [ ] **Port `AutomergeHost`** — always Subduction, own handle map, `query()`, `syncDocument`.
- [ ] **Heads index** — Subduction heads; measure `getAllHeads`; drop `SqliteHeadsStore` if within budget.
- [ ] **Subduction migrations** to the 0.29 API.
- [ ] **Dependent packages** — echo-client, client-services, client, plugin-builder, blade-runner, apps and
      storybook WASM init, CLI build plugins, composer-forensics.
- [ ] **Tests** — port tests on v2 internals; add tests for each v2-patch row in DESIGN.md.

## Phase 3: edge

### Tasks

- [ ] **Bump the catalog**; drop the dxos-owned automerge-repo patch (and `DXOS_OWNED_PATCHES`).
- [ ] **Port the subduction WASM reinit patch** to 0.29.
- [ ] **Port the replicator DO, DO storage, transport and migration 0003** to the 0.29 API.
- [ ] **Port tests** — edge-automerge, db-service, db-e2e, edge-test-harness.

## Phase 4: Validation

### Tasks

- [ ] **Link dxos into edge** (`pnpm link-packages`).
- [ ] **Full dxos suite** — compare failures with `main`'s Check run.
- [ ] **Edge suites.**
- [ ] **Bladerunner ×3 on the linked stack** — compare with Phase 1.
