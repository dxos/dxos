//
// Copyright 2026 DXOS.org
//

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { type Attached, type TargetInfo, attachAll, closeBrowserSocket, detachAll, targetName } from '../cdp.ts';
import { type ProfileSession, startProfiling } from '../collectors/profiler.ts';
import { settlesWithin } from '../deadline.ts';
import { ARMS_FILE, type ArmsRecord, CAPTURE_STAGE, summarize } from './summarize.ts';
import { TARGETS } from './targets.ts';
import { HarnessError, perfDir, workspaceRoot } from './workspace.ts';

export type CaptureOptions = {
  target: string;
  /** A browser's remote debugging port: dev, preview, or an Electron profile started with one. */
  attach: number;
  seconds: number;
  /** Only realms whose URL contains this, and every worker of a matched page, so other tabs are left alone. */
  url?: string;
  /** Reloads the matched pages once profiling has started, to profile a page load. */
  reload?: boolean;
  /** The bundle the page was served from, for source maps; a dev server needs none. */
  dist?: string;
  top: number;
};

type AttachedToTarget = {
  sessionId: string;
  targetInfo: { targetId: string; type: string; url: string; title: string };
};

/** How long a worker gets to say its URL; one that is busy for longer keeps the name it was announced with. */
const WORKER_URL_TIMEOUT_MS = 5_000;

/** How long the workers still attaching when the capture ends get to finish; longer than one takes to say its URL. */
const WORKER_DRAIN_TIMEOUT_MS = 2 * WORKER_URL_TIMEOUT_MS;

/** How long a realm gets to hand over its profile, which a long capture of a busy page makes large. */
const PROFILE_TIMEOUT_MS = 30 * 1_000;

/** Names a worker after its script when the browser announced it without a URL. */
const nameWorker = async (worker: Attached): Promise<void> => {
  const answer = await worker.cdp.trySend<{ result: { value?: string } }>(
    'Runtime.evaluate',
    { expression: 'globalThis.location.href', returnByValue: true },
    { timeoutMs: WORKER_URL_TIMEOUT_MS },
  );
  if (answer?.result.value) {
    worker.info.url = answer.result.value;
    worker.name = targetName(worker.info);
  }
};

type SpawnedWorkers = {
  /** Whether a worker that attaches is profiled; once the capture is over it is only let go. */
  admitting: boolean;
  /** Workers whose profiler runs. */
  profiled: Attached[];
  /** Workers still being attached or named; awaited before the profiles are written, which are named after them. */
  attaching: Map<Promise<void>, Attached>;
};

/** Stops admitting workers and waits a limited time for those being attached. Returns the ones left without a profiler. */
const settleWorkers = async (spawned: SpawnedWorkers): Promise<Attached[]> => {
  // A page can start workers faster than they settle, so waiting for those that come meanwhile may never end.
  spawned.admitting = false;
  await settlesWithin(Promise.all(spawned.attaching.keys()), WORKER_DRAIN_TIMEOUT_MS);
  return [...spawned.attaching.values()].filter((worker) => !spawned.profiled.includes(worker));
};

/**
 * Profiles each worker of `owner` that `known` does not hold: those that run already, and those it starts from now on.
 * With `fromStart`, auto-attach holds a new worker until its profiler runs, since the workers a reload replaces start
 * (and do the database work) before a later attach could reach them.
 */
const profileWorkersOf = async (
  owner: Attached,
  profiler: ProfileSession,
  spawned: SpawnedWorkers,
  { fromStart, known }: { fromStart: boolean; known: ReadonlySet<string> },
) => {
  owner.cdp.on('Target.attachedToTarget', ({ sessionId, targetInfo }: AttachedToTarget) => {
    const cdp = owner.cdp.session(sessionId);
    if (!spawned.admitting) {
      void cdp.trySend('Runtime.runIfWaitingForDebugger');
      cdp.close();
      return;
    }
    const info: TargetInfo = {
      id: targetInfo.targetId,
      type: targetInfo.type,
      url: targetInfo.url,
      title: targetInfo.title,
    };
    const child: Attached = { info, name: targetName(info), kind: 'worker', cdp, hasPerformanceDomain: false };
    const attach = async () => {
      let unnamed: Attached | undefined;
      try {
        if (targetInfo.type === 'worker') {
          // Before the name is asked for, which a busy worker answers late or not at all.
          if (!known.has(info.id) && (await profiler.add(child))) {
            spawned.profiled.push(child);
            unnamed = info.url ? undefined : child;
          }
          // A worker's own workers start paused too, and one that is profiled already can still start new ones.
          await profileWorkersOf(child, profiler, spawned, { fromStart, known });
        }
      } finally {
        // Held targets the capture does not profile (iframes) must still run, or the page hangs.
        await cdp.trySend('Runtime.runIfWaitingForDebugger');
      }
      if (unnamed) {
        // A held worker answers no evaluation until it runs.
        await nameWorker(unnamed);
      }
    };
    const attached = attach().finally(() => spawned.attaching.delete(attached));
    spawned.attaching.set(attached, child);
  });
  await owner.cdp.trySend('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: fromStart,
    flatten: true,
  });
};

/**
 * Profiles every realm of an app someone is already running, for `seconds`, and prints the same
 * digest `summarize` gives a measured run. The capture is the field evidence a scenario must match.
 */
export const capture = async ({
  target: name,
  attach,
  seconds,
  url,
  reload,
  dist,
  top,
}: CaptureOptions): Promise<number> => {
  const target = TARGETS[name];
  if (!target) {
    throw new HarnessError(`unknown target "${name}"; known: ${Object.keys(TARGETS).join(', ')}`);
  }
  const root = workspaceRoot();
  const id = `capture-${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}`;
  const dir = path.join(perfDir(root), 'runs', id);
  const artifacts = path.join(dir, 'results', 'artifacts', id);
  mkdirSync(artifacts, { recursive: true });

  const targets = await attachAll(attach, (info) => url === undefined || info.url.includes(url)).catch(
    (error: unknown) => {
      throw new HarnessError(
        `nothing to attach to on port ${attach}: ${error instanceof Error ? error.message : String(error)}`,
      );
    },
  );
  if (targets.length === 0) {
    await closeBrowserSocket(attach);
    throw new HarnessError(
      `no page or worker on port ${attach}${url === undefined ? '' : ` whose URL contains "${url}"`}`,
    );
  }
  // A debugger session held on a shared worker across a reload keeps it alive, and the reloaded page connects to it
  // and renders nothing, so a reload profiles the pages and the workers they start.
  for (const worker of reload ? targets.filter(({ kind }) => kind !== 'page') : []) {
    worker.cdp.close();
  }
  const profiled = reload ? targets.filter(({ kind }) => kind === 'page') : targets;
  try {
    const profiler = startProfiling(artifacts);
    await profiler.beginStage(CAPTURE_STAGE, profiled);
    process.stderr.write(`profiling ${profiled.map(({ name: realm }) => realm).join(', ')} for ${seconds}s\n`);
    const spawned: SpawnedWorkers = { admitting: true, profiled: [], attaching: new Map() };
    // Chrome's in-browser switch lists dedicated workers without a URL, so `url` cannot match them; a matched page's are
    // reached through the page, which also leaves other tabs' workers alone.
    const known = new Set(targets.map(({ info }) => info.id));
    for (const page of profiled.filter(({ kind }) => kind === 'page')) {
      await profileWorkersOf(page, profiler, spawned, { fromStart: reload === true, known });
      if (reload) {
        await page.cdp.send('Page.reload', {});
      }
    }
    if (reload) {
      process.stderr.write('reloaded the page\n');
    }
    await sleep(seconds * 1000);
    const unattached = await settleWorkers(spawned);
    const { files, unanswered } = await profiler.endStage({ timeoutMs: PROFILE_TIMEOUT_MS });
    const leftOut = new Set([...unattached, ...unanswered]);
    if (leftOut.size > 0) {
      process.stderr.write(
        `left out ${[...leftOut].map(({ name: realm }) => realm).join(', ')}: no answer before the deadline\n`,
      );
    }
    const alsoProfiled = spawned.profiled.filter((worker) => !leftOut.has(worker));
    if (alsoProfiled.length > 0) {
      process.stderr.write(
        `also profiled ${alsoProfiled.map(({ name: realm }) => realm).join(', ')}, ${reload ? 'started by the load' : 'workers of the page'}\n`,
      );
    }
    process.stderr.write(`wrote ${files.length} profiles under ${path.relative(root, artifacts)}\n`);
  } finally {
    detachAll(profiled);
    await closeBrowserSocket(attach);
  }

  writeFileSync(
    path.join(dir, ARMS_FILE),
    JSON.stringify({
      target: target.name,
      candidate: dist ? path.resolve(dist) : path.join(root, target.appDir, target.build.outDir),
    } satisfies ArmsRecord),
  );
  return summarize({ run: id, top, heap: false });
};
