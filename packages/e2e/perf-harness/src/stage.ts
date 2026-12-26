//
// Copyright 2026 DXOS.org
//

import { type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { type Attached, type Cdp, type TargetFilter, detachAll, refreshTargets } from './cdp.ts';
import { type CallCounter, startCallCounting } from './collectors/calls.ts';
import {
  EMPTY_THREAD,
  type ProcessCpu,
  diffProcessCpu,
  diffRealmThreadMetrics,
  diffThreadMetrics,
  readProcessCpu,
  readRealmThreadMetrics,
  readThreadMetrics,
} from './collectors/cpu.ts';
import { type DataReading, diffData, readData } from './collectors/data.ts';
import { EMPTY_DISK, diffDisk, readDisk } from './collectors/disk.ts';
import { type Screencast } from './collectors/frames.ts';
import { requestLatency } from './collectors/latency.ts';
import { readMarks } from './collectors/marks.ts';
import { readDomCounters, readHeap, readProcessFootprint, sumAppFootprint, sumHeapUsed } from './collectors/memory.ts';
import { diffNetwork } from './collectors/network.ts';
import { type ProfileSession } from './collectors/profiler.ts';
import { type ReactReading, diffReact, readReact } from './collectors/react.ts';
import { installWorkerProbe, readResponsiveness } from './collectors/responsiveness.ts';
import { type RpcReading, diffRpc, diffRpcByMethod, readRpc } from './collectors/rpc.ts';
import { recordDetailedDump, takeMemorySnapshot } from './collectors/snapshot.ts';
import { type CounterTrace, STAGE_MARK_PREFIX, startCounterTrace } from './collectors/tracing.ts';
import { type CounterSet, DEFAULT_COUNTERS } from './counters.ts';
import {
  type Comparability,
  type DiskMetrics,
  type Mode,
  type NetworkMetrics,
  type RealmThreadMetrics,
  type StageRow,
  type ThreadMetrics,
} from './types.ts';

/** The stateful, cross-boundary collectors, which can only start once the page target exists. */
export type Instruments = {
  profiler?: ProfileSession;
  screencast?: Screencast;
};

export type RunnerOptions = {
  flow: string;
  mode: Mode;
  /** Fixture size as a stable label (`tasks=2000,depth=3`), so rows group by tier. */
  scale: string;
  iteration: number;
  page: Page;
  /** Browser-level CDP target — the only one that answers `SystemInfo.getProcessInfo`. */
  browserCdp: Cdp;
  debugPort: number;
  network: () => NetworkMetrics;
  comparability: Comparability;
  /**
   * Where to write one screenshot per stage. Omit to take none.
   *
   * Taken AFTER every boundary read, so the capture cannot land inside the interval it depicts —
   * one `page.screenshot` per stage is a rounding error next to the flow, but only because it is
   * outside the measured window rather than because it is fast.
   */
  screenshotDir?: string;
  /**
   * Stages to take a memory snapshot after (`takeMemorySnapshot`), written under
   * `snapshotDir/<stage>/`. Taken last, after the row is complete; list the stages on
   * `comparability.snapshotStages` too, since every later stage inherits the snapshot's cost.
   */
  snapshotStages?: ReadonlySet<string>;
  snapshotDir?: string;
  /** The page's recording: `file` relative to the directory of the rows, and when it started. */
  video?: { file: string; startedAt: number };
  /** Off, a snapshot holds only the allocator dumps; see {@link takeMemorySnapshot}. */
  heapSnapshots?: boolean;
  /**
   * The costed work counters to run (`parseCounters(process.env.DX_PERF_COUNTERS)`); defaults to
   * {@link DEFAULT_COUNTERS}. The React counter also needs `installReactProbe` before navigation.
   */
  counters?: CounterSet;
  /** Where the per-stage call and React breakdowns are written; defaults to a directory under the OS temp dir. */
  counterDir?: string;
  /** The targets each boundary attaches to; defaults to every measured realm. */
  include?: TargetFilter;
  /**
   * The last stage to run; later stages skip their body and record no row. Defaults to
   * `DX_PERF_UNTIL`, which `pnpm perf --until` sets. Work a flow does between stages still runs.
   */
  until?: string;
};

/** A boundary reading: everything sampled together, so a stage's deltas describe one interval. */
type Boundary = {
  at: number;
  cpu: ProcessCpu;
  thread: ThreadMetrics;
  threadByRealm: RealmThreadMetrics[];
  network: NetworkMetrics;
  disk: DiskMetrics;
  rpc: RpcReading[];
  data: DataReading[];
  react?: ReactReading;
};

/**
 * Drives a flow's stages, recording one row per stage.
 *
 * A stage id is the unit of measurement AND of description: each one matches a step `id:` in the
 * flow's `.mdl` QA test, so the spec and the numbers join with no second mapping to keep in sync.
 */
export class StageRunner {
  readonly #options: RunnerOptions;
  readonly #rows: StageRow[] = [];
  #instruments: Instruments = {};
  #fixtureSize: number | undefined;
  #targets: Attached[] = [];
  #index = 0;
  readonly #counters: CounterSet;
  readonly #counterDir: string;
  readonly #calls: CallCounter | undefined;
  readonly #until: string | undefined;
  #past = false;
  #throttled = false;

  constructor(options: RunnerOptions) {
    this.#options = options;
    this.#until = options.until ?? (process.env.DX_PERF_UNTIL || undefined);
    this.#counters = options.counters ?? DEFAULT_COUNTERS;
    this.#counterDir = options.counterDir ?? path.join(tmpdir(), 'dxos-perf-counters');
    this.#calls = this.#counters.calls ? startCallCounting(this.#counterDir) : undefined;
  }

  get rows(): StageRow[] {
    return this.#rows;
  }

  get targets(): Attached[] {
    return this.#targets;
  }

  /** Records what the fixture actually built, once it is known. */
  setFixtureSize(size: number): void {
    this.#fixtureSize = size;
  }

  /**
   * Adopts an already-attached set, so the caller can start the profiler before the first stage.
   * Sessions it replaces are closed: one left attached to a worker outlives the runner's view of it.
   */
  adopt(targets: Attached[]): void {
    const adopted = new Set(targets);
    detachAll(this.#targets.filter((target) => !adopted.has(target)));
    this.#targets = targets;
  }

  /**
   * Installs the profiler and screencast after construction.
   *
   * Separate from the constructor because both need an attached page target, which does not exist
   * until the app has booted — and `boot` is itself a measured stage.
   */
  attachInstruments(instruments: Instruments): void {
    this.#instruments = instruments;
  }

  /**
   * A user-timing mark delimiting the stage, which is how a browser-wide trace attributes work.
   *
   * Inside the measured window on purpose: a mark is a single `performance.mark` call, and moving
   * it outside would leave the trace's stage boundaries offset from `wallMs`'s.
   */
  async #mark(id: string, edge: 'begin' | 'end'): Promise<void> {
    await this.#options.page
      .evaluate((name: string) => performance.mark(name), `${STAGE_MARK_PREFIX}${id}:${edge}`)
      .catch(() => undefined);
  }

  /** Applies `comparability.cpuThrottle` through the page's session, once. */
  async #throttle(): Promise<void> {
    const { page, comparability } = this.#options;
    if (this.#throttled || !comparability.cpuThrottle) {
      return;
    }
    this.#throttled = true;
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: comparability.cpuThrottle });
  }

  /** One PNG per stage, for a reviewer who wants to see what the numbers describe. */
  async #screenshot(id: string): Promise<string | undefined> {
    const { screenshotDir, page } = this.#options;
    if (!screenshotDir) {
      return undefined;
    }
    const file = path.join(screenshotDir, `${id}.png`);
    // Never fatal, and that includes creating the directory: this runs after the stage's error
    // boundary has closed, so a throw here rejects `stage()` before it pushes the measured row —
    // losing the measurement over its illustration.
    try {
      mkdirSync(screenshotDir, { recursive: true });
    } catch {
      return undefined;
    }
    return page
      .screenshot({ path: file })
      .then(() => file)
      .catch(() => undefined);
  }

  /**
   * Runs one stage, bracketing `body` with the boundary reads; nothing once past {@link RunnerOptions.until}.
   *
   * @param restartsApp The stage reloads the app, which starts every realm's counters over under the
   *   same names; its opening readings are dropped, so each realm's closing reading is the stage's whole.
   */
  async stage(
    id: string,
    body: () => Promise<void>,
    { restartsApp = false }: { restartsApp?: boolean } = {},
  ): Promise<StageRow | undefined> {
    if (this.#past) {
      return undefined;
    }
    this.#past = id === this.#until;
    const { page, browserCdp, debugPort, network, mode, video } = this.#options;
    await this.#throttle();

    this.#targets = await refreshTargets(debugPort, this.#targets, this.#options.include);
    if (restartsApp) {
      // A debugger session left on the shared coordinator across the restart keeps the new page's
      // worker from ever connecting, so workers are detached here and attached afresh at the close.
      this.#targets = this.#targets.filter((target) => {
        if (target.kind !== 'page') {
          target.cdp.close();
        }
        return target.kind === 'page';
      });
    }
    const pageTarget = this.#targets.find((target) => target.kind === 'page');
    // A worker that appeared since the last boundary has no probe yet; the call is idempotent.
    await Promise.all(this.#targets.map(installWorkerProbe));

    // Named for the stage about to run, so every artifact says which stage it covers.
    this.#instruments.screencast?.beginStage(id);
    await this.#instruments.profiler?.beginStage(id, this.#targets);

    // Started before the opening reads, so enabling coverage and tracing is not charged to the
    // stage; both only count inside it (coverage is zeroed here, the trace is cut at the marks).
    await this.#calls?.beginStage(this.#targets);
    const counterTrace = await this.#startCounterTrace(id);

    // Drained and discarded: samples produced between stages belong to neither, and leaving them
    // would charge the previous stage's tail to this one.
    await readResponsiveness(page, this.#targets).catch(() => undefined);

    const before: Boundary = {
      at: Date.now(),
      cpu: await readProcessCpu(browserCdp),
      thread: pageTarget ? await readThreadMetrics(pageTarget) : { ...EMPTY_THREAD },
      threadByRealm: await readRealmThreadMetrics(this.#targets),
      network: network(),
      disk: await readDisk(this.#targets),
      rpc: await readRpc(this.#targets),
      data: await readData(this.#targets),
      react: this.#counters.react ? await readReact(pageTarget) : undefined,
    };

    let ok = true;
    let error: string | undefined;
    try {
      await this.#mark(id, 'begin');
      await body();
    } catch (caught) {
      // Recorded rather than thrown: a stage that fails still produced the metrics up to its
      // failure, and a flow that aborts mid-way leaves no row saying which stage broke.
      ok = false;
      error = caught instanceof Error ? caught.message : String(caught);
    }

    await this.#mark(id, 'end');
    if (restartsApp) {
      Object.assign(before, {
        thread: { ...EMPTY_THREAD },
        threadByRealm: [],
        disk: { ...EMPTY_DISK },
        rpc: [],
        data: [],
      });
    }
    const wallMs = Date.now() - before.at;
    const cpu = diffProcessCpu(before.cpu, await readProcessCpu(browserCdp));
    const thread = pageTarget
      ? diffThreadMetrics(before.thread, await readThreadMetrics(pageTarget))
      : { ...EMPTY_THREAD };
    const networkDelta = diffNetwork(before.network, network());
    // Read BEFORE the refresh, so a realm is diffed against the same realm set the opening boundary
    // saw; one that appeared mid-stage is picked up by the refresh and reported whole, which is
    // correct — it did all its work inside this stage.
    const threadByRealm = diffRealmThreadMetrics(before.threadByRealm, await readRealmThreadMetrics(this.#targets));

    // Refreshed before the per-realm readings: a stage can BRING a realm into existence — `boot` is
    // where the shared worker running ECHO first appears — and a set captured only at the opening
    // boundary would report that stage's heap as the page's alone.
    this.#targets = await refreshTargets(debugPort, this.#targets, this.#options.include);

    // AFTER the refresh, unlike the readings above, and the difference is load-bearing. SQLite runs
    // in the dedicated worker, and `boot` is the stage that creates it: read against the opening
    // set, boot found no instrumented realm at either boundary and reported `realms: 0` with no
    // I/O, so opening the database and running migrations — the largest disk event in the flow —
    // was missing from every run. A realm that appeared during the stage contributes its whole
    // counters, which is right: it did that work inside this stage.
    const diskDelta = diffDisk(before.disk, await readDisk(this.#targets));
    // After the refresh for the same reason as disk: `boot` is the stage that creates the worker
    // serving every later RPC, so a set captured at the opening boundary would miss it entirely.
    const rpcAfter = await readRpc(this.#targets);
    const rpc = diffRpc(before.rpc, rpcAfter);
    const rpcCallsByMethod = diffRpcByMethod(before.rpc, rpcAfter);
    // After the refresh, like RPC: the worker `boot` creates holds the database and automerge.
    const data = diffData(before.data, await readData(this.#targets));
    // After the refresh, like data: a mark is an instant, so the stage owns every one taken since it opened.
    const latency = requestLatency(await readMarks(this.#targets, before.at));
    const closingPage = this.#targets.find((target) => target.kind === 'page');
    const reactAfter = this.#counters.react ? await readReact(closingPage) : undefined;
    const react = reactAfter
      ? diffReact(before.react, reactAfter, { stage: id, outputDir: this.#counterDir })
      : undefined;

    const responsiveness = await readResponsiveness(page, this.#targets);
    const domCounters = await readDomCounters(closingPage);

    // Before the footprint read, which records a trace of its own and cannot while this one runs.
    // After every CPU reading, so flushing the trace buffers is charged to no stage.
    const traceCounters = await counterTrace?.stop().catch(() => undefined);

    // LAST of the closing reads, and at the boundary rather than sampled. It starts and ends a
    // trace around one dump, which costs ~100 ms — an order of magnitude more than every other
    // read here — so taking it first put the harness's own overhead, and whatever the app did
    // during it, inside the CPU, thread, network, disk and RPC deltas that close the same stage.
    const footprint = await readProcessFootprint(browserCdp);

    const stills = this.#instruments.screencast?.endStage();
    const profiled = await this.#instruments.profiler?.endStage();
    const profiles = profiled?.files ?? [];

    // Before the heap read's GC, so a snapshot stage can compare the footprint above with what one
    // collection leaves of it.
    const { snapshotStages, snapshotDir } = this.#options;
    const snapshotting = snapshotDir && snapshotStages?.has(id);
    const preGcHeap = snapshotting ? await readHeap(this.#targets, { collect: false }) : undefined;
    const preGc = snapshotting ? await recordDetailedDump(browserCdp, { deterministic: false }) : undefined;

    // Heap last, because it forces a GC: read earlier it would charge the collection's CPU to this
    // stage, and read before the DOM counters it would drop nodes the stage had just created.
    const heap = await readHeap(this.#targets);

    // After the heap read: reading coverage serializes every function's counts inside the realm,
    // an allocation that would otherwise land in this stage's heap.
    const calls = await this.#calls?.endStage(id);

    // After the heap read, which is the last thing charged to the stage: a screenshot forces a
    // paint and a PNG encode, and neither belongs in this stage's numbers or the next one's.
    const shot = await this.#screenshot(id);

    // Not caught: a snapshot that times out keeps serializing into every later stage.
    const snapshot = snapshotting
      ? await takeMemorySnapshot({
          browserCdp,
          targets: this.#targets,
          dir: path.join(snapshotDir, id),
          preGc,
          preGcHeap,
          heapSnapshots: this.#options.heapSnapshots,
        })
      : undefined;

    const artifacts = [
      ...profiles,
      ...(stills?.files ?? []),
      ...(shot ? [shot] : []),
      ...(snapshot?.files ?? []),
      ...(calls?.file ? [calls.file] : []),
      ...(react ? [react.file] : []),
    ];
    const row: StageRow = {
      flow: this.#options.flow,
      stage: id,
      stageIndex: this.#index,
      mode,
      scale: this.#options.scale,
      ...(this.#fixtureSize === undefined ? {} : { fixtureSize: this.#fixtureSize }),
      iteration: this.#options.iteration,
      ok,
      ...(error ? { error } : {}),
      startedAt: new Date(before.at).toISOString(),
      ...(video ? { video: { file: video.file, offsetMs: before.at - video.startedAt } } : {}),
      wallMs,
      cpuMsTotal: cpu.totalMs,
      cpuMsByProcess: cpu.byProcess,
      thread,
      threadByRealm,
      ...(profiled ? { cpuMsByRealm: profiled.cpu } : {}),
      heap,
      heapUsedTotalBytes: sumHeapUsed(heap),
      footprint,
      appFootprintBytes: sumAppFootprint(footprint),
      domNodes: domCounters.nodes,
      domListeners: domCounters.listeners,
      domDocuments: domCounters.documents,
      network: networkDelta,
      disk: diskDelta,
      rpc,
      ...(Object.keys(rpcCallsByMethod).length > 0 ? { rpcCallsByMethod } : {}),
      ...(traceCounters ? { traceCounters } : {}),
      ...(calls ? { jsCalls: calls.calls } : {}),
      ...(react ? { react: react.counters } : {}),
      data,
      ...(latency ? { latency } : {}),
      responsiveness: {
        ...responsiveness,
        ...(stills ? { stillFrameMaxMs: stills.maxMs, stillFrameCount: stills.count } : {}),
      },
      comparability: this.#options.comparability,
      ...(artifacts.length > 0 ? { artifacts } : {}),
    };

    this.#index += 1;
    this.#rows.push(row);
    return row;
  }

  /**
   * A counter trace for the stage, or undefined when one cannot start — another trace is recording
   * (the boot trace, which then carries the counts itself) or the browser refused.
   */
  async #startCounterTrace(id: string): Promise<CounterTrace | undefined> {
    if (!this.#counters.trace) {
      return undefined;
    }
    return startCounterTrace(this.#options.browserCdp, { stage: id, outputDir: this.#counterDir }).catch(
      () => undefined,
    );
  }

  /**
   * Closes every target session; the next stage boundary re-attaches what is live.
   *
   * Required before navigating away: a debugger session held on a shared worker keeps it alive
   * across the unload, and the page that loads next connects to it and renders nothing.
   */
  detach(): void {
    detachAll(this.#targets);
    this.#targets = [];
  }

  dispose(): void {
    this.detach();
  }
}
