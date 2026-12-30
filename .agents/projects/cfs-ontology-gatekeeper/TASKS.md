# CFS ontology gatekeeper — TASKS

Design: [DESIGN.md](./DESIGN.md). Code: `~/Code/dxos/skyflare-os`, local checkout of `skylight`, uncommitted.

## Phase 0 — ground

- [x] Credentials in `.secrets/` (cloudflare, skyflare-os, github-oauth, linear, slack-oauth, google-oauth).
- [x] Locate the deployments and the source (`dxos/skyflare-os`; `mosaic`, `skylight`).
- [x] Map Rich's ontology work and mosaic's `gatekeeper-echo`.
- [x] Local stack builds and answers (mosaic, port 8931).
- [x] `@dxos/echo-orm` runs in a skyflare-os Worker on Durable Object SQLite (pkg.pr.new build `84e1fa9`, 4 workerd tests).
- [x] Five source databases for Alien Labs, 24 source resources with audiences (`src/fixtures`, 15 checks).
- [x] Local skylight stack runs with four signed-in users (mireille, omar, dario, petra) plus admin.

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

## Status 2026-12-30 (end of first session)

Done, all uncommitted in `~/Code/dxos/skyflare-os` (local `skylight`):

- [x] `packages/gatekeeper-ontology`: five mounts, connect as a directory person, entity resources and picker, filtered reads with observations, `verifyObserverAccess`, `describeAccess` (38 workerd tests, 24 page tests).
- [x] Embedded page at `/gatekeepers/ontology`: graph, view-as, access matrix, sources.
- [x] `demos/ontology`: `setup.mjs`, `run-setup.mjs`, three Autocue flows and takes, 66 screenshots.
- [x] Deployed to `dev.skyflareos.dx.pub` as `skyflare-os-dev-gatekeeper-ontology` (`deploy/public/targets/dev.jsonc` gained one entry).
- [x] Flaky first-test timeout: cause was the lazy import of the worker module graph; fixed with a setup file.

Open:

- [ ] A branch in skyflare-os and a commit (the branch guard refused creation; the user must name one).
- [ ] Deployed worker predates the federator memo fix; redeploy after commit.
- [ ] `/gatekeeper/ontology/<valid-shaped unknown account>/signin` returns 500, should be 404.
- [ ] Record the agent flow live (typing the connection mention), not as a replay.
- [ ] Real identity in place of the person picker; live sources (HttpAdapter or D1) and where audiences come from then.
- [ ] `@dxos/echo-orm` on npm or vendored: pkg.pr.new breaks skyflare-os's registry policy test.
- [ ] Report the echo-orm findings to Rich (see DESIGN.md).
