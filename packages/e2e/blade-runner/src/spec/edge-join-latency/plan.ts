//
// Copyright 2026 DXOS.org
//

import fs from 'node:fs';
import path from 'node:path';

import { asyncTimeout } from '@dxos/async';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';

import { type SchedulerEnvImpl } from '../../env/index.ts';
import {
  type Platform,
  type ReplicantBrain,
  type ReplicantsSummary,
  type TestPlan,
  type TestProps,
  onCleanupSignal,
} from '../../plan/index.ts';
import { writeQaReport } from '../../qa-report.ts';
import { ClientReplicant, type SpaceDigest } from '../../replicants/client-replicant.ts';
import { describeError } from '../../util.ts';
import { type EdgeTarget, assertCanCleanUp, canonical, isDevLikeTarget, urlsFor } from '../edge-stress/index.ts';

//
// Spec.
//

export type EdgeJoinLatencySpec = {
  platform: Platform;
  edge: EdgeTarget;
  /** Objects the seeder writes before any joiner is admitted — the size of the space under test. */
  objects: number;
  /** Peers that accept an invitation, each an identity of its own, each timed independently. */
  joiners: number;
  /**
   * Give every client an EDGE agent.
   *
   * Required, not cosmetic: `shareSpace` opens a DELEGATED invitation, which EDGE redeems on behalf
   * of a member, and with no agent `EdgeInvitationHandler` answers `No agents in the space.` and
   * the seeder admits each joiner itself — a different system than this plan measures. Exposed
   * rather than hardcoded so the no-agent path stays testable; with it on, a client that cannot get
   * an agent fails the run.
   */
  agents: boolean;
  /**
   * Ceiling on one joiner's catch-up. Exceeding it fails that joiner rather than the run, so a
   * single stuck peer still yields timings for the rest.
   */
  joinTimeoutMs: number;
  /** Ceiling on the seeder's own upload before any joiner starts; the measurement is invalid without it. */
  seedTimeoutMs: number;
  /** Delete the space and identities the run created, through the self-serve routes. */
  cleanup: boolean;
};

export type JoinMeasurement = {
  joiner: number;
  /**
   * The invitation proper: `spaces.join` to `Invitation_State.SUCCESS`, i.e. the guest's
   * credentials replicated into the space's control feed. It does not include bringing the peer up
   * or opening the invitation, and it stops before the space itself is available — that is
   * replication, and it scales with the space rather than with the exchange.
   */
  admittedMs: number;
  /** Space available locally once admitted: the root document loading. Part of replication. */
  spaceReadyMs: number | undefined;
  /** `spaceReadyMs` plus catching up to holding every object. The replication half. */
  replicationMs: number | undefined;
  /** `admittedMs + replicationMs`, i.e. what a user waits from accepting an invitation. */
  syncedMs: number | undefined;
  objects: number;
  /** Replication cost per object; the number to watch as a space grows. */
  msPerObject: number | undefined;
  ok: boolean;
  error?: string;
  /**
   * When this joiner finished, not when the run did. Joiners are measured one after another, so
   * these differ by seconds — which is what keeps their events apart in a store that deduplicates
   * on (uuid, timestamp), the uuid being shared by everything from one commit.
   */
  at: string;
};

export type EdgeJoinLatencyResult = {
  ok: boolean;
  edge: string;
  objects: number;
  joiners: number;
  /** Seeder's upload time — how long the space took to reach EDGE before anyone joined. */
  seedMs: number;
  measurements: JoinMeasurement[];
  /** Medians rather than means: one stuck joiner should not move the headline number. */
  medianAdmittedMs: number | undefined;
  medianSpaceReadyMs: number | undefined;
  medianReplicationMs: number | undefined;
  medianSyncedMs: number | undefined;
  maxSyncedMs: number | undefined;
  /**
   * Mean and sample spread of `syncedMs` across the joiners that finished. Trended nightly rather
   * than the median, because a band needs a centre and a width and a median has no width: a run
   * whose mean held while its spread doubled is a regression the medians above cannot show.
   */
  meanSyncedMs: number | undefined;
  stddevSyncedMs: number | undefined;
  /**
   * Whether each successive joiner took longer than the last. Flat is the expected shape; a rising
   * one means joiners are contending — measured against a degraded local stack, never against dev.
   */
  monotonicGrowth: boolean;
  /**
   * Whether EDGE redeemed the DELEGATED invitations or the seeder admitted each joiner itself.
   * `disabled` and `failed` are not the same run: the first deliberately measures the slower
   * fallback, the second is a broken environment whose numbers mean nothing. Latency is comparable
   * across runs only where this matches.
   */
  agents: 'disabled' | 'provisioned' | 'failed';
};

export const DEFAULT_SPEC: EdgeJoinLatencySpec = {
  platform: 'nodejs',
  edge: 'local',
  objects: 100,
  joiners: 5,
  agents: true,
  joinTimeoutMs: 5 * 60_000,
  seedTimeoutMs: 10 * 60_000,
  cleanup: true,
};

export const resolveSpec = (overrides: Partial<EdgeJoinLatencySpec> = {}): EdgeJoinLatencySpec => ({
  ...DEFAULT_SPEC,
  ...overrides,
});

/**
 * An EDGE agent could not be provisioned. Distinct from a join failure so the per-joiner fallback
 * can rethrow it: a client without an agent is a broken precondition, not a slow joiner, and
 * running the remaining joiners against it only spends minutes producing rows that say the same
 * thing.
 */
class AgentProvisioningError extends Error {
  static is(err: unknown): err is AgentProvisioningError {
    return err instanceof AgentProvisioningError;
  }

  constructor(label: string, options: { cause: unknown }) {
    super(`EDGE agent could not be provisioned for ${label}`, options);
    this.name = 'AgentProvisioningError';
  }
}

//
// The measurement.
//

const POLL_INTERVAL_MS = 250;
const CLEANUP_TIMEOUT_MS = 60_000;

/**
 * Poll until `read` matches `expected`, or the budget runs out.
 *
 * Deliberately digest-based rather than `getSyncState`: sync state is unreliable between EDGE and
 * the client (inkandswitch/subduction#286), and a latency number derived from a signal that lies is
 * worse than no number at all.
 */
const awaitDigest = async (
  read: () => Promise<SpaceDigest>,
  expected: string,
  budgetMs: number,
): Promise<{ ok: boolean; elapsedMs: number; last: string }> => {
  const began = Date.now();
  const deadline = began + budgetMs;
  let last = '';
  for (;;) {
    last = canonical(await read());
    if (last === expected) {
      return { ok: true, elapsedMs: Date.now() - began, last };
    }
    if (Date.now() > deadline) {
      return { ok: false, elapsedMs: Date.now() - began, last };
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
};

/** What one joiner's attempt produced, before it is turned into a row. */
export type JoinAttempt = {
  spaceReadyMs: number;
  settled: { ok: boolean; elapsedMs: number };
};

/**
 * Measures one joiner, bounded end to end by `budgetMs`.
 *
 * The bound covers the whole attempt, not only the digest wait: an admitted peer whose space never
 * becomes ready blocks inside `joinSpace` with no deadline of its own, and an unbounded attempt there
 * held the nightly job until GitHub cancelled it — no summary, and no cleanup of a shared deployment.
 * `progress` is written by the attempt as it goes, so a joiner cut off after admission keeps its
 * `admittedMs`. `isFatal` errors are rethrown rather than recorded: they condemn every later joiner too.
 */
export const measureJoiner = async ({
  joiner,
  objects,
  budgetMs,
  isFatal,
  attempt,
}: {
  joiner: number;
  objects: number;
  budgetMs: number;
  isFatal: (err: unknown) => boolean;
  attempt: (progress: { admittedMs: number }, deadline: number) => Promise<JoinAttempt>;
}): Promise<JoinMeasurement> => {
  const progress = { admittedMs: 0 };
  const failed = (error: string): JoinMeasurement => ({
    joiner,
    admittedMs: progress.admittedMs,
    spaceReadyMs: undefined,
    replicationMs: undefined,
    syncedMs: undefined,
    objects,
    msPerObject: undefined,
    ok: false,
    error,
    at: new Date().toISOString(),
  });

  // Compared by identity, so an inner RPC timeout is not mistaken for the budget running out.
  const overBudget = new Error('joiner over budget');
  let result: JoinAttempt;
  try {
    result = await asyncTimeout(attempt(progress, Date.now() + budgetMs), budgetMs, overBudget);
  } catch (err) {
    if (err === overBudget) {
      return failed(
        progress.admittedMs > 0
          ? `admitted, but the space was not held within ${budgetMs}ms`
          : // `joinSpace` reports admission only together with readiness, so a hang inside it is either.
            `join did not complete within ${budgetMs}ms`,
      );
    }
    if (isFatal(err)) {
      throw err;
    }
    // Message alone is not enough from CI: `Invalid space id.` named neither the call that threw nor
    // the cause under it, and the replicant never logged it because the error crossed the RPC
    // boundary. The artifact has to carry what a local repro would show.
    return failed(describeError(err));
  }

  const { spaceReadyMs, settled } = result;
  // The space loading locally is replication, not invitation, so it belongs on this side of the split
  // even though `joinSpace` is what waited for it.
  const replicationMs = settled.ok ? spaceReadyMs + settled.elapsedMs : undefined;
  return {
    joiner,
    admittedMs: progress.admittedMs,
    spaceReadyMs,
    replicationMs,
    syncedMs: replicationMs === undefined ? undefined : progress.admittedMs + replicationMs,
    objects,
    msPerObject: replicationMs !== undefined && objects > 0 ? replicationMs / objects : undefined,
    ok: settled.ok,
    error: settled.ok ? undefined : `digest still differed after ${budgetMs}ms`,
    at: new Date().toISOString(),
  };
};

/**
 * How long a peer takes to accept an invitation to an existing space and hold all of it.
 *
 * The stress plan cannot express this: its fleet is fixed before any command runs, and every
 * identity that is online when a space is created joins it immediately, so there is no late joiner
 * to time. Here the joiners are spawned only once the space exists and has reached EDGE.
 */
export class EdgeJoinLatency implements TestPlan<EdgeJoinLatencySpec, EdgeJoinLatencyResult> {
  defaultSpec(): EdgeJoinLatencySpec {
    return DEFAULT_SPEC;
  }

  async run(
    env: SchedulerEnvImpl<EdgeJoinLatencySpec>,
    params: TestProps<EdgeJoinLatencySpec>,
  ): Promise<EdgeJoinLatencyResult> {
    const spec = resolveSpec(params.spec);
    const { edgeUrl, hubUrl } = urlsFor(spec.edge);
    assertCanCleanUp(spec.edge, spec.cleanup);
    const resultPath = path.join(params.outDir, 'join-latency.json');
    log.info('edge-join-latency starting', { edgeUrl, spec });
    const startedAt = Date.now();
    let failure: string | undefined;

    const spawned: ReplicantBrain<ClientReplicant>[] = [];
    const identityDids: string[] = [];
    const measurements: JoinMeasurement[] = [];
    let spaceId: string | undefined;
    let seedMs = 0;
    // Falsified by the first client that cannot get an agent, never the other way round: `disabled`
    // and `failed` describe different runs, and collapsing them would have the summary blame a
    // broken environment on a config choice.
    let agents: EdgeJoinLatencyResult['agents'] = spec.agents ? 'provisioned' : 'disabled';

    const spawn = async (label: string): Promise<ReplicantBrain<ClientReplicant>> => {
      const replicant = await env.spawn(ClientReplicant, { platform: spec.platform });
      // Never `partitions`: the offline proxy cannot front an `https:` endpoint, and nothing here
      // cuts a link anyway.
      await replicant.brain.init({ edgeUrl, agents: spec.agents, partitions: false });
      const { identityDid } = await replicant.brain.createIdentity({ displayName: label });
      identityDids.push(identityDid);
      // Tracked from the moment an identity exists, not once the client is fully provisioned:
      // `_cleanup` walks `spawned`, so a client that fails a later step would otherwise leave its
      // identity behind in a shared environment. Kept index-aligned with `identityDids`, which
      // `_cleanup` reads by index to name what it could not delete.
      spawned.push(replicant);
      // The self-serve cleanup routes 403 an identity with no Hub account; one fixed alias per slot
      // rebinds rather than accumulating rows. It is also what `createAgent` needs — EDGE hosts an
      // agent only for an identity bound to an account.
      // Fatal for the same reason `createAgent` is, and counted as the same failure: EDGE hosts an
      // agent only for an identity bound to an account, so a binding that fails has already decided
      // the agent cannot exist.
      if (isDevLikeTarget(spec.edge)) {
        try {
          await replicant.brain.bindTestAccount({ hubUrl, email: `test+bladerunner-join-${label}@dxos.org` });
        } catch (err) {
          if (spec.agents) {
            agents = 'failed';
          }
          throw new AgentProvisioningError(label, { cause: err });
        }
      }
      // The seeder's agent is what makes the invitation an EDGE-redeemed DELEGATED one; the
      // joiners get one too so every client in the fleet is agent-backed, which is the topology a
      // real deployment has and the one this measurement is meant to describe.
      //
      // Fatal, not best-effort: without an agent `EdgeInvitationHandler` answers `No agents in the
      // space.` and the seeder admits every joiner directly, which is a different system than the
      // one this plan exists to measure. A green run of the wrong measurement is worse than a red
      // one — the numbers land in a nightly trend that nobody re-reads the caveat for.
      if (spec.agents) {
        try {
          await replicant.brain.createAgent();
        } catch (err) {
          agents = 'failed';
          throw new AgentProvisioningError(label, { cause: err });
        }
      }
      return replicant;
    };

    // Same reason as the soak plan: SIGTERM skips `finally`, and a killed run would otherwise leave
    // its space and every identity behind.
    const unregisterCleanup = onCleanupSignal(async () => {
      if (spec.cleanup) {
        await this._cleanup(edgeUrl, spawned, spaceId, identityDids);
      }
    });

    try {
      const seeder = await spawn('seeder');
      const created = await seeder.brain.createSpace({ label: 'join-latency' });
      // Kept in a local as well: the outer binding is what `finally` cleans up, but only this one
      // is narrowed to a string for the closures below.
      const space = created.spaceId;
      spaceId = space;

      // One document per object: the unit a joiner has to fetch is a document, so this is the
      // dimension the latency actually scales with.
      const seedBegan = Date.now();
      for (let index = 0; index < spec.objects; index++) {
        await seeder.brain.createDocument({
          spaceId: space,
          docId: `obj-${index}`,
          counterSlots: 1,
        });
      }
      await seeder.brain.flush({ spaceId: space });
      const expected = canonical(await seeder.brain.digest({ spaceId: space }));
      seedMs = Date.now() - seedBegan;
      log.info('space seeded and flushed to edge', { objects: spec.objects, seedMs });
      invariant(seedMs < spec.seedTimeoutMs, `seeding took ${seedMs}ms, over the ${spec.seedTimeoutMs}ms budget`);

      // Joiners are timed independently and sequentially: run in parallel they would contend for
      // the same EDGE connection budget and measure each other rather than the system.
      for (let joiner = 0; joiner < spec.joiners; joiner++) {
        const measurement = await measureJoiner({
          joiner,
          objects: spec.objects,
          budgetMs: spec.joinTimeoutMs,
          // A missing agent is the precondition for every remaining joiner too, not one bad row.
          isFatal: AgentProvisioningError.is,
          // Spawning and sharing are inside the bound because they fail too — a local stack under
          // load 500s on `/db/spaces/:id/join` — and one joiner's failure must cost only its own row.
          // Neither is timed: bringing a peer up and opening an invitation are the harness's cost.
          attempt: async (progress, deadline) => {
            const peer = await spawn(`joiner-${joiner}`);
            const { invitationCode } = await seeder.brain.shareSpace({ spaceId: space });
            const joined = await peer.brain.joinSpace({ invitationCode });
            progress.admittedMs = joined.admittedMs;
            // `async`/`await` rather than returning the call: an RPC handle's return is itself a
            // promise, so passing it through unawaited types as `Promise<Promise<SpaceDigest>>`.
            const settled = await awaitDigest(
              async () => await peer.brain.digest({ spaceId: space }),
              expected,
              Math.max(0, deadline - Date.now()),
            );
            return { spaceReadyMs: joined.spaceReadyMs, settled };
          },
        });
        measurements.push(measurement);
        log.info('joiner measured', { ...measurements[measurements.length - 1] });
      }

      const result = this._summarize(edgeUrl, spec, seedMs, measurements, agents);
      invariant(
        result.ok,
        `joiners failed to sync: ${measurements
          .filter((measurement) => !measurement.ok)
          .map((measurement) => `${measurement.joiner} (${measurement.error})`)
          .join(', ')}`,
      );
      return result;
    } catch (err) {
      failure = describeError(err);
      throw err;
    } finally {
      // Nested so no artifact can cost the cleanup: these run against a shared deployment, and a
      // write that threw here — a full disk, a missing `outDir` — would strand this run's identities
      // and its space on it. Losing the numbers is recoverable; leaking the state is not.
      try {
        // In `finally` so the artifacts exist however the run ended: a green/red verdict with no
        // numbers behind it is the one output a CI job must never produce.
        const summary = this._summarize(edgeUrl, spec, seedMs, measurements, agents);
        fs.writeFileSync(resultPath, `${JSON.stringify(summary, null, 2)}\n`);
        fs.writeFileSync(path.join(params.outDir, 'summary.md'), renderSummary(summary));
        fs.writeFileSync(
          path.join(params.outDir, 'join-latency.events.ndjson'),
          renderEvents(summary, new Date().toISOString())
            .map((event) => `${JSON.stringify(event)}\n`)
            .join(''),
        );
        writeQaReport('edge-join-latency', {
          path: ['edge-join-latency', `join a space of ${spec.objects} objects`],
          variant: spec.edge,
          kind: 'perf',
          file: 'packages/e2e/blade-runner/src/spec/edge-join-latency/plan.ts',
          ok: summary.ok && failure === undefined,
          error: failure,
          startedAt,
          durationMs: Date.now() - startedAt,
          metrics: {
            synced: { value: summary.medianSyncedMs, unit: 'ms' },
            syncedMax: { value: summary.maxSyncedMs, unit: 'ms' },
            admitted: { value: summary.medianAdmittedMs, unit: 'ms' },
            spaceReady: { value: summary.medianSpaceReadyMs, unit: 'ms' },
            replication: { value: summary.medianReplicationMs, unit: 'ms' },
            seed: { value: seedMs > 0 ? seedMs : undefined, unit: 'ms' },
          },
        });
      } finally {
        unregisterCleanup();
        if (spec.cleanup) {
          await this._cleanup(edgeUrl, spawned, spaceId, identityDids);
        }
      }
    }
  }

  /** Shared by the success path and the `finally`, so both report the same shape. */
  private _summarize(
    edgeUrl: string,
    spec: EdgeJoinLatencySpec,
    seedMs: number,
    measurements: JoinMeasurement[],
    agents: EdgeJoinLatencyResult['agents'],
  ): EdgeJoinLatencyResult {
    const ok = measurements.filter((measurement) => measurement.ok);
    const median = (pick: (measurement: JoinMeasurement) => number | undefined): number | undefined => {
      const values = ok.flatMap((measurement) => {
        const value = pick(measurement);
        return value === undefined ? [] : [value];
      });
      values.sort((left, right) => left - right);
      return values.length > 0 ? values[Math.floor(values.length / 2)] : undefined;
    };
    const synced = ok.map((measurement) => measurement.syncedMs ?? 0);
    const meanSyncedMs =
      synced.length > 0 ? synced.reduce((total, value) => total + value, 0) / synced.length : undefined;
    // Sample rather than population: five joiners estimate a spread, they do not constitute one.
    // Undefined below two, where there is nothing to be spread apart.
    const stddevSyncedMs =
      meanSyncedMs === undefined || synced.length < 2
        ? undefined
        : Math.sqrt(synced.reduce((total, value) => total + (value - meanSyncedMs) ** 2, 0) / (synced.length - 1));
    return {
      ok: measurements.length === spec.joiners && measurements.every((measurement) => measurement.ok),
      edge: edgeUrl,
      objects: spec.objects,
      joiners: spec.joiners,
      seedMs,
      measurements,
      medianAdmittedMs: median((measurement) => measurement.admittedMs),
      medianSpaceReadyMs: median((measurement) => measurement.spaceReadyMs),
      medianReplicationMs: median((measurement) => measurement.replicationMs),
      medianSyncedMs: median((measurement) => measurement.syncedMs),
      maxSyncedMs: synced.length > 0 ? Math.max(...synced) : undefined,
      meanSyncedMs,
      stddevSyncedMs,
      // Compared in join order, not sorted: the question is whether each joiner paid more than the
      // one before it.
      monotonicGrowth: synced.length > 1 && synced.every((value, index) => index === 0 || value > synced[index - 1]),
      agents,
    };
  }

  /**
   * Every identity deletes itself; the seeder also deletes the space it owns. Nothing throws — a
   * cleanup failure must not mask the measurement.
   *
   * Self-serve only: the identity signs a verifiable presentation for exactly the data it created.
   * No admin-key fallback, deliberately — a shared secret that can delete anything is not something
   * a test should carry, and it would mask the case this cleanup exists to prove.
   */
  private async _cleanup(
    edgeUrl: string,
    spawned: ReplicantBrain<ClientReplicant>[],
    spaceId: string | undefined,
    identityDids: string[],
  ): Promise<void> {
    let accepted = 0;
    const refused: string[] = [];
    for (const [index, replicant] of spawned.entries()) {
      try {
        // Only the seeder (index 0) owns the space; a joiner deleting it would be refused.
        // Bounded: the replicant may be the joiner that timed out, still wedged, and one hung call
        // here would strand every identity after it.
        const result = await asyncTimeout(
          replicant.brain.deleteOwnData({ spaceIds: index === 0 && spaceId ? [spaceId] : [] }),
          CLEANUP_TIMEOUT_MS,
        );
        accepted += result.accepted.length;
        refused.push(...result.refused);
      } catch (err) {
        log.warn('cleanup threw', { index, err });
        refused.push(identityDids[index] ?? `replicant-${index}`);
      }
    }

    if (refused.length > 0) {
      // Loud: these are real rows left in a shared environment, and the trace is the only record.
      log.error('cleanup left data behind', { edgeUrl, ids: refused });
    }
    log.info('cleanup done', { accepted, refused });
  }

  async analyze(
    params: TestProps<EdgeJoinLatencySpec>,
    summary: ReplicantsSummary,
    result: EdgeJoinLatencyResult,
  ): Promise<EdgeJoinLatencyResult> {
    log.info('edge-join-latency result', { result });
    return result;
  }
}

/**
 * The run as the events `scripts/ci-event.mjs --batch` posts: one fact per joiner, and one for the
 * run itself.
 *
 * Per joiner rather than a precomputed mean and spread, so the statistics are derived where they are
 * read. An event store computes `avg`, `stddevSamp` and `quantile` over rows, which means a night
 * that ran twice aggregates as one population of joiners instead of as an average of averages, and a
 * question nobody asked yet does not need a new field shipped and backfilled before it can be.
 *
 * The run event is not redundant with them: `seedMs` and `agents` describe the run, not any joiner,
 * and a run whose joiners all failed emits no joiner events at all — without it that night would be
 * invisible rather than red.
 *
 * Undefined fields are dropped by `JSON.stringify`, so a joiner that produced no number sends no
 * property rather than a zero an average would quietly absorb.
 */
const renderEvents = (result: EdgeJoinLatencyResult, at: string) => [
  {
    event: 'ci.edge-join-latency',
    timestamp: at,
    properties: {
      ok: result.ok,
      edge: result.edge,
      objects: result.objects,
      joiners: result.joiners,
      joinersOk: result.measurements.filter((measurement) => measurement.ok).length,
      agents: result.agents,
      seedMs: result.seedMs,
    },
  },
  ...result.measurements.map((measurement) => ({
    event: 'ci.edge-join-latency.joiner',
    timestamp: measurement.at,
    // Five joiners share the run's commit, and so would share a dedup uuid without this.
    dedup: `joiner-${measurement.joiner}`,
    properties: {
      joiner: measurement.joiner,
      ok: measurement.ok,
      admittedMs: measurement.admittedMs,
      spaceReadyMs: measurement.spaceReadyMs,
      replicationMs: measurement.replicationMs,
      syncedMs: measurement.syncedMs,
      msPerObject: measurement.msPerObject,
      error: measurement.error,
      // Carried from the run so a query over joiners can filter on comparability without joining
      // back to it: latency is only comparable where the deployment, the size and `agents` match.
      edge: result.edge,
      objects: result.objects,
      agents: result.agents,
    },
  })),
];

/**
 * The run as a CI job summary. Written by the plan rather than by a workflow script so the same
 * table appears locally, and so nothing has to re-derive the verdict from the JSON.
 */
const renderSummary = (result: EdgeJoinLatencyResult): string => {
  const ms = (value: number | undefined) => (value === undefined ? '—' : `${(value / 1000).toFixed(1)}s`);
  const share = (part: number | undefined, whole: number | undefined) =>
    part === undefined || whole === undefined || whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`;
  // Derived rather than stored: the two halves of replication always sum to it, so a second field
  // would only be a way for them to disagree.
  const objectsMs = (measurement: JoinMeasurement) =>
    measurement.replicationMs === undefined || measurement.spaceReadyMs === undefined
      ? undefined
      : measurement.replicationMs - measurement.spaceReadyMs;
  const rows = result.measurements
    .map((measurement) =>
      [
        `| ${measurement.joiner}`,
        measurement.ok ? '✅' : '❌',
        ms(measurement.admittedMs),
        ms(measurement.spaceReadyMs),
        ms(objectsMs(measurement)),
        ms(measurement.syncedMs),
        measurement.msPerObject === undefined ? '—' : `${measurement.msPerObject.toFixed(0)}ms`,
        `${measurement.error ?? ''} |`,
      ].join(' | '),
    )
    .join('\n');
  return [
    `## ${result.ok ? '✅' : '❌'} Join latency — ${result.objects} objects, ${result.joiners} joiners`,
    '',
    `Against \`${result.edge}\`. Seeded and flushed to EDGE in ${ms(result.seedMs)}.${
      {
        provisioned: '',
        disabled: ' ⚠️ Agents off — the seeder admitted every joiner itself, which is slower.',
        failed: ' ❌ An EDGE agent could not be provisioned; the run stopped and these numbers are partial.',
      }[result.agents]
    }`,
    '',
    '| | Median | Share of total |',
    '| --- | --- | --- |',
    `| Invitation — credentials replicated | ${ms(result.medianAdmittedMs)} | ${share(result.medianAdmittedMs, result.medianSyncedMs)} |`,
    `| Replication | ${ms(result.medianReplicationMs)} | ${share(result.medianReplicationMs, result.medianSyncedMs)} |`,
    `| — of which, space available | ${ms(result.medianSpaceReadyMs)} | |`,
    `| **Accept to fully synced** | **${ms(result.medianSyncedMs)}** | |`,
    '',
    `Slowest joiner ${ms(result.maxSyncedMs)}, mean ${ms(result.meanSyncedMs)} ± ${ms(result.stddevSyncedMs)}.${
      result.monotonicGrowth
        ? ' ⚠️ Every joiner took longer than the one before it — joiners are contending, or the stack is degrading.'
        : ''
    }`,
    '',
    '| Joiner | | Invitation | Space ready | Objects | Total | Per object | Error |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    rows,
    '',
  ].join('\n');
};
