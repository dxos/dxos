#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

/**
 * Records two (or more) people using the app at once, each with their own identity, as one side-by-side video.
 *
 * Every peer is its own persistent Chromium profile in a temporary directory, so each has separate storage (OPFS,
 * IndexedDB, localStorage) and therefore a separate HALO identity. The profile is on disk, as a person's is: an
 * incognito context drops a site's OPFS a few minutes after its last page goes, so a peer that left for longer would
 * come back as someone new. The directories are deleted when the take ends, since they hold the peers' keys.
 * Each page is recorded by `recorder.mjs` (2x VP9 from the screencast) and carries `overlay.mjs`'s cursor and
 * ripple. The recorders share one clock: they are cut at the same instant once the off-camera setup steps
 * end, and whatever residual skew remains is written to `timeline.json` and corrected by `compose.mjs`,
 * which tiles the panes and burns the step captions across the full width.
 *
 *   node pair.mjs --flow packages/apps/composer-app/autocue/two-peer-collaboration.mjs \
 *     --url http://127.0.0.1:4173 --out /tmp/pair [--peers Alice,Bob] [--scale 2] [--mp4 on]
 *
 * A flow exports `steps`: `{ name, setup?, caption?, run }`, where `run({ peers, caption, speed, sleep, thumbnail })` gets each
 * peer by its lowercased name (`peers.alice.page`, `peers.alice.click(locator)`). Steps run in order; a
 * step's `name` is its caption unless it sets `caption: false` or captions itself. A flow may also export
 * `boot`, the lowercased names of the peers to boot before its steps; the others start on a blank page, for a
 * person whose first visit is a step (opening an invitation link).
 */

import { chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { canCompose, composeSideBySide } from './compose.mjs';
import { createOverlay } from './overlay.mjs';
import { hasFullFfmpeg, startRecorder } from './recorder.mjs';
import { flowSource, recordingInfo } from './recording.mjs';

const parseArgs = () => {
  const args = process.argv.slice(2);
  const options = {
    'url': 'http://127.0.0.1:4173',
    'out': 'pair-out',
    'peers': 'Alice,Bob',
    // Composer shows its navtree sidebar from 1024 CSS px (`lg`), the narrowest width that still reads as desktop.
    'width': 1024,
    'height': 900,
    'scale': 2,
    'fps': 25,
    'crf': 28,
    'quality': 92,
    'theme': 'dark',
    // A plank, not the sidebar: Composer's sidebar renders well before any space content does.
    'ready': '[data-testid="deck.plank"]',
    'ready-timeout': 180_000,
    // A cold dev server can serve the dedicated worker slower than the client's 15 s port timeout, which
    // fails the boot for good ("System Error"); a reload against the now-warm server boots.
    'boot-attempts': 3,
    // `serial` boots one peer at a time: two cold boots at once double the worker's module load.
    'boot': 'serial',
    // Boots a throwaway context first, so the peers load from a warm server and their first attempt counts.
    'warm': 'on',
    'action-timeout': 30_000,
    // Milliseconds between steps, so each one's result lands on screen before the next caption replaces it.
    'pace': 1_500,
    // Milliseconds the cursor rests on a target before the click, so a viewer sees what is about to be chosen.
    'dwell': 400,
    'mp4': 'off',
  };
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index].replace(/^--/, '');
    const value = args[index + 1];
    options[key] = /^[\d.]+$/.test(value) ? Number(value) : value;
  }
  if (!options.flow) {
    console.error('usage: pair.mjs --flow <flow.mjs> [--url <app>] [--out <dir>] [--peers Alice,Bob]');
    process.exit(2);
  }
  return options;
};

const options = parseArgs();
if (!hasFullFfmpeg() || !canCompose()) {
  console.error(
    "pair.mjs needs an ffmpeg with libvpx-vp9 and drawtext on PATH (or FFMPEG_PATH), such as Homebrew's ffmpeg-full: it records and composes with it",
  );
  process.exit(1);
}
mkdirSync(options.out, { recursive: true });

// The cloud sandbox needs the pinned executable, the egress proxy, and a TLS 1.2 cap (see the `cloud-sandbox` skill).
const sandbox = process.env.CLAUDE_CODE_REMOTE ? process.env.HTTPS_PROXY : undefined;
const launchOptions = {
  headless: true,
  executablePath: sandbox ? '/opt/pw-browsers/chromium' : undefined,
  args: [
    ...(sandbox
      ? [
          '--no-sandbox',
          `--proxy-server=${sandbox}`,
          '--proxy-bypass-list=127.0.0.1;localhost',
          '--ssl-version-max=tls1.2',
        ]
      : []),
    // `deviceScaleFactor` alone leaves the screencast at CSS size; forcing it browser-wide makes the frames 2x.
    ...(options.scale !== 1 ? [`--force-device-scale-factor=${options.scale}`] : []),
  ],
};

/** The peers' profile directories, deleted however the process ends. */
const profiles = [];
process.on('exit', () => profiles.forEach((profile) => rmSync(profile, { recursive: true, force: true })));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What Composer logs, and shows, once client initialization has failed for good; only a reload recovers. */
const FATAL_CONSOLE = /client initialization failed|fatal dialog/;
const FATAL_TEXT = 'Refresh the page to continue';

/**
 * Loads the app and waits for `--ready`, reloading when the client fails to initialize.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} label
 */
const bootPage = async (page, label) => {
  let fatal = false;
  const onConsole = (message) => {
    if (message.type() === 'error' && FATAL_CONSOLE.test(message.text())) {
      fatal = true;
    }
  };
  page.on('console', onConsole);
  try {
    for (let attempt = 1; attempt <= options['boot-attempts']; attempt++) {
      fatal = false;
      const started = Date.now();
      await (attempt === 1 ? page.goto(options.url) : page.reload());
      const deadline = started + options['ready-timeout'];
      while (Date.now() < deadline && !fatal) {
        if (
          await page
            .locator(options.ready)
            .first()
            .isVisible()
            .catch(() => false)
        ) {
          console.error(`${label}: booted in ${Date.now() - started} ms (attempt ${attempt})`);
          return;
        }
        if (
          await page
            .getByText(FATAL_TEXT)
            .first()
            .isVisible()
            .catch(() => false)
        ) {
          fatal = true;
          break;
        }
        await sleep(500);
      }
      console.error(`${label}: boot attempt ${attempt} ${fatal ? 'failed to initialize the client' : 'timed out'}`);
    }
    throw new Error(`${label}: did not boot after ${options['boot-attempts']} attempts (see the pane recording)`);
  } finally {
    page.off('console', onConsole);
  }
};

/**
 * One person: an isolated context (its own identity), a recorded page, and gestures that show the cursor.
 *
 * @param {string} name
 */
const createPeer = async (name) => {
  const viewport = { width: options.width, height: options.height };
  const profile = mkdtempSync(path.join(os.tmpdir(), `pair-${name.toLowerCase()}-`));
  profiles.push(profile);
  const context = await chromium.launchPersistentContext(profile, {
    ...launchOptions,
    viewport,
    deviceScaleFactor: options.scale,
    colorScheme: options.theme,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(options['action-timeout']);
  const overlay = createOverlay(page, { enabled: true, feed: false });
  let lastPointer = { x: 0, y: 0 };

  // The app logs invitation and auth codes as JSON to the console (as the e2e `AppManager` reads them), so a
  // flow can hand a code from one peer to the other without reading it off the screen.
  const consoleValues = new Map();
  const waiters = [];
  page.on('console', (message) => {
    const text = message.text();
    const start = text.indexOf('{');
    if (start < 0) {
      return;
    }
    try {
      const json = JSON.parse(text.slice(start));
      for (const [key, value] of Object.entries(json)) {
        consoleValues.set(key, value);
        waiters.filter((waiter) => waiter.key === key).forEach((waiter) => waiter.resolve(value));
      }
    } catch {}
  });

  const recorder = await startRecorder(page, {
    dir: path.join(options.out, name.toLowerCase()),
    file: path.join(options.out, `${name.toLowerCase()}.webm`),
    size: { width: options.width * options.scale, height: options.height * options.scale },
    fps: options.fps,
    crf: options.crf,
    quality: options.quality,
  });

  /** A selector string or a Locator. */
  const resolve = (target) => (typeof target === 'string' ? page.locator(target).first() : target);

  /** Glides the real pointer and the overlay cursor together, so a peer sharing the pointer sees it where it is drawn. */
  const glide = async (point, steps) => {
    const from = lastPointer;
    for (let step = 1; step <= steps; step++) {
      const x = from.x + ((point.x - from.x) * step) / steps;
      const y = from.y + ((point.y - from.y) * step) / steps;
      await page.mouse.move(x, y);
      await overlay.moveCursor({ x, y });
    }
    lastPointer = point;
  };

  return {
    name,
    page,
    context,
    recorder,
    /** Glides the cursor to the target, rests on it, ripples, then clicks for real. */
    click: async (target, clickOptions) => {
      const locator = resolve(target);
      await locator.waitFor({ state: 'visible' });
      const box = await locator.boundingBox();
      if (box) {
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await glide(point, 12);
        await sleep(options.dwell);
        await overlay.click(point);
      }
      await locator.click(clickOptions);
    },
    /** Glides the cursor to `point` in `steps` moves, for flows where the pointer's path is the subject. */
    move: (point, { steps = 20 } = {}) => glide(point, steps),
    /** Moves the pointer a pixel in place, so a surface that a closed dialog uncovered learns where it is. */
    nudge: () => glide({ x: lastPointer.x + 1, y: lastPointer.y }, 1),
    /** Types a character at a time so the text visibly arrives (and replicates) on camera. */
    type: async (text, { delay = 45 } = {}) => {
      await page.keyboard.type(text, { delay });
    },
    /**
     * Resolves with the next value the app logs under `key` (e.g. `invitationCode`, `authCode`). Call it before
     * the gesture that produces the value, or pass `latest: true` to accept one already logged.
     */
    nextConsoleValue: (key, { latest = false, timeout = 60_000 } = {}) => {
      if (latest && consoleValues.has(key)) {
        return Promise.resolve(consoleValues.get(key));
      }
      return new Promise((resolvePromise, reject) => {
        const timer = setTimeout(() => reject(new Error(`${name}: no "${key}" logged within ${timeout}ms`)), timeout);
        waiters.push({
          key,
          resolve: (value) => {
            clearTimeout(timer);
            resolvePromise(value);
          },
        });
      });
    },
  };
};

const names = options.peers.split(',').map((name) => name.trim());
const peerList = await Promise.all(names.map(createPeer));
const peers = Object.fromEntries(peerList.map((peer) => [peer.name.toLowerCase(), peer]));

const flowFile = path.resolve(options.flow);
const flow = await import(pathToFileURL(flowFile).href);
// A failed read leaves the source to be read again with the recording metadata, which tolerates failure.
const source = (() => {
  try {
    return flowSource(flowFile);
  } catch (error) {
    console.error('could not read the flow source:', error);
    return undefined;
  }
})();
const steps = flow.steps ?? [];

/** Caption timeline, in ms from the shared cut; empty until the take starts. */
const captions = [];
let takeStart;
const caption = (text, subtitle) => {
  if (takeStart !== undefined) {
    captions.push({ ms: Date.now() - takeStart, text, ...(subtitle ? { subtitle } : {}) });
  }
};

const SPEED_ID = '__demo_speed__';
/** `speed` changes in ms from the shared cut, for `trim-static.mjs` to play those stretches faster. */
const speedChanges = [];
/** When the flow marked its thumbnail, in ms from the shared cut. */
let thumbnailMs;

/** Makes the picture on every pane now the demo's thumbnail; the last mark wins. */
const thumbnail = async () => {
  await sleep(400);
  if (takeStart !== undefined) {
    thumbnailMs = Date.now() - takeStart;
  }
  await sleep(400);
};

/**
 * Plays what follows at `factor` times speed in the cut (`1` returns to normal), for stretches that are motion
 * without content, like an agent working. Every pane carries a badge meanwhile, so the jump is not a lie.
 */
const speed = async (requested = 1) => {
  const rounded = Math.round(Number(requested));
  const factor = Number.isFinite(rounded) ? Math.max(1, rounded) : 1;
  if (takeStart !== undefined) {
    speedChanges.push({ ms: Date.now() - takeStart, factor });
  }
  await Promise.all(
    peerList.map((peer) =>
      peer.page.evaluate(
        ({ id, factor }) => {
          document.getElementById(id)?.remove();
          if (factor === 1) {
            return;
          }
          const badge = document.createElement('div');
          badge.id = id;
          badge.style.cssText = [
            'position:fixed',
            'top:16px',
            'right:16px',
            'z-index:2147483647',
            'padding:6px 12px',
            'border-radius:999px',
            'background:rgba(17,17,17,0.85)',
            'color:#fff',
            'font:600 15px/1.2 ui-sans-serif,system-ui,sans-serif',
            'pointer-events:none',
          ].join(';');
          badge.textContent = `\u23e9 ${factor}\u00d7`;
          document.body.appendChild(badge);
        },
        { id: SPEED_ID, factor },
      ),
    ),
  );
};

const stepsDir = path.join(options.out, 'steps');
mkdirSync(stepsDir, { recursive: true });

const results = [];
let failed = false;
try {
  // Booting is never the subject: it is cut with the setup steps. A failed boot is reported like a failed step, so the panes recorded so far still show why.
  const boot = async () => {
    if (options.warm === 'on') {
      const browser = await chromium.launch(launchOptions);
      const context = await browser.newContext({ viewport: { width: options.width, height: options.height } });
      // Only primes the server, so its own failure is not the take's.
      await bootPage(await context.newPage(), 'warm-up')
        .catch((error) => console.error(String(error?.message ?? error)))
        .finally(() => browser.close());
    }
    const booted = flow.boot ? peerList.filter((peer) => flow.boot.includes(peer.name.toLowerCase())) : peerList;
    if (options.boot === 'parallel') {
      await Promise.all(booted.map((peer) => bootPage(peer.page, peer.name)));
    } else {
      for (const peer of booted) {
        await bootPage(peer.page, peer.name);
      }
    }
  };
  await boot().catch((error) => {
    failed = true;
    results.push({ step: 0, name: 'boot', ok: false, error: String(error?.message ?? error) });
  });

  for (const [index, step] of (failed ? [] : steps).entries()) {
    const number = String(index + 1).padStart(2, '0');
    if (!step.setup && takeStart === undefined) {
      // One instant for every pane: the recorders restart their clocks together, so pane N's frame at t shows
      // the same wall-clock moment as pane 1's. Any skew between the calls is measured and composed away.
      peerList.forEach((peer) => peer.recorder.cut());
      takeStart = Math.min(...peerList.map((peer) => peer.recorder.started));
    }
    if (!step.setup && step.caption !== false) {
      caption(typeof step.caption === 'string' ? step.caption : step.name, step.subtitle);
    }
    const started = Date.now();
    try {
      await step.run({ peers, caption, speed, sleep, thumbnail });
      results.push({ step: index + 1, name: step.name, ok: true, ms: Date.now() - started });
    } catch (error) {
      failed = true;
      results.push({ step: index + 1, name: step.name, ok: false, error: String(error?.message ?? error) });
    } finally {
      await Promise.all(
        peerList.map((peer) =>
          peer.page
            .screenshot({ path: path.join(stepsDir, `${number}-${peer.name.toLowerCase()}.png`) })
            .catch(() => {}),
        ),
      );
    }
    if (failed) {
      break;
    }
    if (!step.setup) {
      await sleep(step.pace ?? options.pace);
    }
  }
} finally {
  // `stop` is what writes each pane's video, so it runs even after a failure: the take up to the failing step
  // is the evidence of where it went wrong.
  // Read from a live page, so before the browser closes; `pack.mjs` needs it to bundle the take.
  // A failed read must not skip the stops and the close below, which save the take.
  const recording = await recordingInfo({
    page: peerList[0].page,
    flowFile,
    source,
    appUrl: options.url,
    target: 'browser',
  }).catch((error) => {
    console.error('could not read the recording metadata:', error);
    return undefined;
  });
  // A message, not the `Error`: an `Error` serializes to `{}` in `timeline.json` and the summary.
  const stopped = await Promise.all(
    peerList.map((peer) => peer.recorder.stop().catch((error) => ({ error: String(error?.message ?? error) }))),
  );
  const stopFailed = stopped.some((result) => result.error);
  await Promise.all(peerList.map((peer) => peer.context.close().catch(() => {})));

  const base = takeStart ?? Math.min(...peerList.map((peer) => peer.recorder.started));
  // `steps` is `driver.mjs`'s caption shape, so `trim-static.mjs --timeline` can trim the composed video.
  const timeline = {
    started: base,
    peers: peerList.map((peer, index) => ({
      name: peer.name,
      file: stopped[index].file,
      // Set when a frame write failed: the pane's footage ends early.
      lost: stopped[index].lost,
      // Set when the recorder produced no file: the pane has no footage.
      error: stopped[index].error,
      offsetMs: peer.recorder.started - base,
    })),
    steps: captions,
    speed: speedChanges,
    thumbnail: thumbnailMs,
    flow: recording?.flow,
    recording,
    results,
  };
  writeFileSync(path.join(options.out, 'timeline.json'), JSON.stringify(timeline, null, 2));

  let composed;
  if (stopped.every((result) => result.file)) {
    composed = await composeSideBySide({
      inputs: timeline.peers.map(({ name, file, offsetMs }) => ({ file, label: name, offsetMs })),
      captions,
      out: path.join(options.out, 'side-by-side.webm'),
      fps: options.fps,
      mp4: options.mp4 === 'on',
      // Reported in the summary rather than thrown, which would drop the step results it prints.
    }).catch((error) => ({ error: String(error?.message ?? error) }));
  }
  console.log(
    JSON.stringify(
      { ok: !failed && !stopFailed && !composed?.error, steps: results, timeline: timeline.peers, composed },
      null,
      2,
    ),
  );
  // A pane with no recording is a failed take even when every step passed.
  process.exitCode = failed || stopFailed ? 1 : 0;
}
