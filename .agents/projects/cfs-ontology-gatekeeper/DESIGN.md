# CFS ontology gatekeeper — DESIGN

_Resume: see TASKS.md. Spike; code lives in `dxos/skyflare-os`, uncommitted on a local checkout of `skylight`._

## Goal

Show that an ECHO ontology is one Cloudflare OS (CFS) gatekeeper: a company's entity graph, joined
from several external systems, with permissions on semantic entities. The audience is people
deciding whether ECHO belongs in CFS, so the demo has to be legible in the stock CFS UI.

## The claim

ECHO already records where every object and fact came from. CFS already checks, per person, that
they could read everything a gadget read. Neither does both: ECHO has no access control below a
space, and CFS has no schema that crosses services. Joined, an entity such as a customer has an
audience derived from its sources, and CFS enforces it with no new kernel rule.

## What exists

| Where | What |
| --- | --- |
| `dxos/skyflare-os@mosaic` | `packages/echo`, `packages/echo-sqlite` (ports of the DXOS packages), `packages/gatekeeper-echo` (a workspace store, not a gatekeeper: no accounts, no observations), Autocue demo harness with scripted users. |
| `dxos/skyflare-os@skylight` | The public deployment, `dev.skyflareos.dx.pub`: Bluesky sign-in, billing. |
| `dxos/dxos` | `@dxos/types` entities, `@dxos/echo-memory` facts with required source attribution, connectors that key objects by foreign key, the "Alien Labs" sample company. |

Mosaic's store grants by gadget and object family. Its security plan lists labels on data as a later
stage. This spike takes the gatekeeper route instead, which needs no kernel change.

## Design

`packages/gatekeeper-ontology`, a full gatekeeper.

- **Graph.** `@dxos/echo-orm` (Rich, #14947) is the data layer. Each source is a `Mount` that maps
  its tables onto the ontology's ECHO types, and a `Federator` answers one ECHO query across the
  mounts. Nothing is copied: a row is read from its source on demand and shown as an ECHO object
  whose address, `echo-fk:<space>:<mount>:<table/key>`, names where it came from.
- **Sources.** SQL databases, one per system (D1 on Cloudflare, SQLite locally): GitHub, Linear,
  Slack, a CRM and a staff directory for one invented company. Each row names the source resource
  that governs it (a repo, a channel, a pipeline), and each source resource has a captured
  audience. The HTTP adapter can replace a database with the live API later.
- **Identity.** People are joined across sources by the directory's handles; organizations by
  domain. Connecting an account to the gatekeeper says which directory person the CFS user is.
- **Resources.** An entity (customer, project, person) is the grantable resource, addressed by URL.
  The whole graph is a coarser one.
- **Reads.** Every read reports the source resources behind the data it returns as `subresources`.
  Data the connected account cannot read at its source is left out.
- **Sharing.** `verifyObserverAccess` admits a collaborator only if their directory person is in
  the audience of every reported source resource.
- **Own UX.** The account's app page shows the entity graph and, for a selected entity, each
  person's access and the sources that decide it.

## Decisions

- **2026-12-30** — Build on `mosaic`, not upstream: it has ECHO on Durable Object SQLite and the
  demo harness.
- **2026-12-30** — A gatekeeper, not an extension of the workspace store: per-entity audiences are
  expressible today through `subresources`, and the store's access rules are under kernel review.
- **2026-12-30** — Audiences are captured at import. A gatekeeper cannot call another vendor's
  verifier, so it cannot ask GitHub at read time.
- **2026-12-30** — Build on `skylight`, not `mosaic` (supersedes the entry below): `skylight` has
  upstream's share preflight, where a gatekeeper describes who can read each source resource and
  the stock share dialog matches recipients against it. `mosaic` lacks it, merging `main` into
  `mosaic` conflicts in four kernel files, and the gatekeeper needs nothing from mosaic's ECHO
  ports once the data layer is the published `@dxos/echo-orm`.
- **2026-12-30** — `@dxos/echo-orm` over an imported graph: the user's framing is that ECHO ORM is
  the gatekeeper, a federated row keeps its source in its address, and nothing has to be synced.
  Consumed in skyflare-os as a published build, not ported; the risk to retire first is whether it
  bundles and runs in a Worker there.
- **2026-12-30** — Develop and record against the local stack; deploy after it works. The dev site
  allows Bluesky sign-in only.
- **2026-12-30** — Fixture data, not live APIs: the demo must be repeatable and hold no real
  person's data.

## Open

- Whether the ontology store should be the workspace store with labels, once mosaic has them.
- Verified identity: a DXOS credential in place of a claimed directory person.
- Facts extracted by a model have a source but an aggregate over them does not say which sources it
  read; raw graph queries need the same treatment as reads.

## Findings

**`@dxos/echo-orm`**

- `SqliteAdapter.introspect()` fails with `SQLITE_AUTH` in a Durable Object that also uses `storage.kv`: it runs a pragma on Cloudflare's `_cf_KV` table.
- A ref needs one column equal to the target's key, so joins by domain, label, URL or a compound key are done outside the federator.
- No `contains`, and no filters on nested fields.
- A typename maps once per mount, so CRM contacts could not also be `Person`.
- The `unix-s` codec does not read Slack's text timestamps; `enum` maps integer codes only; no computed columns.
- Cost in a Worker: 2.3 MiB bundle (709 KiB gzipped) with the page; first federated read about 30 ms; module import about 1.8 s under the test pool.

**Cloudflare OS**

- Observation subresources are never shown by the stock UI, so only the gatekeeper's own page can show which sources decided a read.
- Share preflight matches `describeAccess` principals only against email-shaped logins; enforcement at open time uses the recipient's own connected account and works for any login.
- `createAccount()` gets no user identity, so per-user access needs a connect step.
- Verifiers are same-vendor, so this gatekeeper must itself know each source's audience.
