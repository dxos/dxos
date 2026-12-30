# CFS ontology gatekeeper — TASKS

Design: [DESIGN.md](./DESIGN.md). Code: `~/Code/dxos/skyflare-os`, local checkout of `skylight`, uncommitted.

## Phase 0 — ground

- [x] Credentials in `.secrets/` (cloudflare, skyflare-os, github-oauth, linear, slack-oauth, google-oauth).
- [x] Locate the deployments and the source (`dxos/skyflare-os`; `mosaic`, `skylight`).
- [x] Map Rich's ontology work and mosaic's `gatekeeper-echo`.
- [x] Local stack builds and answers (mosaic, port 8931).
- [x] `@dxos/echo-orm` runs in a skyflare-os Worker on Durable Object SQLite (pkg.pr.new build `84e1fa9`, 4 workerd tests).
- [x] Five source databases for Alien Labs, 24 source resources with audiences (`src/fixtures`, 15 checks).
- [ ] Local skylight stack runs with three signed-in users.

## Phase 1 — gatekeeper skeleton

- [ ] `packages/gatekeeper-ontology` bound as `GATEKEEPER_ONTOLOGY`, listed in Connections.
- [ ] Connect flow that picks the directory person an account stands for.
- [ ] Entity resource type, with a picker.

## Phase 2 — ontology and data

- [ ] Fixture company: directory, GitHub, Linear, Slack, CRM, each record with its source resource.
- [ ] Mapping to ECHO types, identity join, facts with attribution.
- [ ] Graph Durable Object on `echo-sqlite`, seeded from the fixtures.

## Phase 3 — permissions

- [ ] Session API; every read reports `subresources`; data filtered by the connected account.
- [ ] `verifyObserverAccess` against captured audiences.
- [ ] Tests: a collaborator without a source is refused; with it, admitted.

## Phase 4 — UX and proof

- [ ] App page: entity graph, per-entity access for each person.
- [ ] Autocue flows: build from an entity, share and be refused, the access view.
- [ ] Screenshots and a short deck.
- [ ] Deploy to Cloudflare.
