#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

import { parseArgs } from 'node:util';

import { capture } from './capture.ts';
import { compare } from './compare.ts';
import { doctor } from './doctor.ts';
import { freeze, thaw } from './freeze.ts';
import { gate } from './gate.ts';
import { readLedger } from './ledger.ts';
import { RELAY_PORT, relay } from './relay.ts';
import { runCommand } from './run.ts';
import { scenarioCheck, scenarioNew } from './scenario.ts';
import { installInterruptHandlers } from './session.ts';
import { expand, summarize } from './summarize.ts';
import { type Conditions } from './targets.ts';
import { HarnessError, derivePorts, errorCode, workspaceRoot } from './workspace.ts';

const HELP = `perf: build, serve and measure the app, and say whether a change helped.

usage: pnpm perf <command> [options]

  doctor                  ports, load, lock and tree; exit 4 if a measurement would fail or mislead
  run [-n 3]              measure the working tree: stage table, score against the CI budgets
  compare --base <ref>    paired A/B of HEAD against <ref>; the verdict is the exit code
  summarize [<run>]       where the CPU went: top functions by self time, or by the change in
                          self time between a compare's arms; source-mapped, one handle per row
  expand <handle>         a summary row's callers and callees
  capture --attach <port> profile every realm of an app someone is running (dev, preview, Electron
                          with a debugging port) for --seconds 20, and print the summary; your own
                          Chrome works once chrome://inspect/#remote-debugging is on (port 9222).
                          --url <text> keeps realms whose URL contains it, and every worker of a page it
                          keeps; --reload profiles a load
  relay [--attach 9222] [--port 9333]
                          hold one approved connection to your Chrome and share it, so captures
                          through --attach 9333 do not each ask you to click Allow
  scenario new <name> --reproduces <text>
                          scaffold a scenario spec that reproduces a field report
  scenario check <name> [--capture <run>] [--inject <stage>:<ms>] [--rounds 6]
                          before registering: A/A stability, injected-slowdown sensitivity, and
                          overlap with the capture's hot functions
  gate                    the boot-graph budget CI gates every PR on
  ledger [-n 10]          this worktree's past measurements (.perf/ledger.tsv)
  freeze / thaw           pin the harness for an optimization loop: edits to it are refused,
                          budgets cannot be rewritten, and compare voids a verdict after it moved

compare
  --metric <pattern>      metric ids the verdict rests on; repeatable, * matches anything:
                          'wall > boot', 'reactRenders > *', 'run > peak app footprint'.
                          Default: the work counters the nightly budgets (steady run to run).
                          Targets share one 5% false-call budget, so each extra one needs more rounds
  --threshold <percent>   smallest change that counts (default: work 5%, stage times 10%, run 5%)
  --min-rounds 6 --max-rounds 12 --max-minutes 60
  --base HEAD             A/A: both arms are the same tree, which shows this machine's noise
  --check <command>       must pass before anything is measured; repeatable, e.g.
                          --check 'moon run composer-app:test'
  --allow-harness-change  measure even though the harness differs between the arms (otherwise void)
  --json                  one JSON line instead of the table

summarize
  --stage <stage>  --realm <text>  --top 30
  --heap                  the memory snapshots of a \`run --snapshots\` instead of the CPU profiles

run
  --snapshots <list>      heap snapshots at idle, a stage id, or end (comma-separated); every
                          stage after one is perturbed, so the run compares with nothing else

common: --target composer  --scenario <name> (run, compare: measure a scenario instead of the flow)
         --ignore-load  --lock-wait <minutes, default 60>

conditions (run, compare, scenario check; every arm shares them, and rows record them)
  --until <stage>         skip every stage after this one; setup between stages still runs
  --http2                 serve over HTTP/2 with a self-signed certificate, as production's CDN does
  --service-worker        build with the PWA service worker on (a separate cached bundle)
  --cpu-throttle <n>      slow the page n times (Emulation.setCPUThrottlingRate)
  --offline               reach nothing but loopback: every other request goes to a proxy that refuses
                          and logs it, and the bundle's EDGE URL is a closed loopback port
  --edge <url>            the same partition, except TLS to this non-production EDGE, which the
                          bundle points at; production EDGE is refused
  --telemetry             PostHog (events, exceptions, session replay) and OTel export on, as shipped,
                          delivered to a loopback sink that counts and drops them (a separate bundle)
  --channel <name>        build as a release channel (dev, preview, staging), e.g. to match a user's app

compare exits 0 improved, 1 regressed, 2 no change, 3 inconclusive, 4 could not measure.
HEAD must be committed: each attempt is a commit, so the ledger can name what was measured.
`;

const CHANNELS = ['dev', 'preview', 'staging'] as const;

const channelOf = (value: string): (typeof CHANNELS)[number] => {
  const channel = CHANNELS.find((known) => known === value);
  if (!channel) {
    throw new HarnessError(`--channel is one of ${CHANNELS.join(', ')}, not "${value}"`);
  }
  return channel;
};

const integer = (value: string | undefined, fallback: number, name: string): number => {
  if (value === undefined) {
    return fallback;
  }
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new HarnessError(`--${name} takes a non-negative number, not "${value}"`);
  }
  return parsed;
};

const main = async (): Promise<number> => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      'target': { type: 'string', default: 'composer' },
      'scenario': { type: 'string' },
      'attach': { type: 'string' },
      'port': { type: 'string' },
      'url': { type: 'string' },
      'reload': { type: 'boolean', default: false },
      'seconds': { type: 'string' },
      'dist': { type: 'string' },
      'reproduces': { type: 'string' },
      'inject': { type: 'string' },
      'capture': { type: 'string' },
      'rounds': { type: 'string' },
      'base': { type: 'string' },
      'metric': { type: 'string', multiple: true },
      'check': { type: 'string', multiple: true },
      'allow-harness-change': { type: 'boolean', default: false },
      'threshold': { type: 'string' },
      'min-rounds': { type: 'string' },
      'max-rounds': { type: 'string' },
      'max-minutes': { type: 'string' },
      'iterations': { type: 'string', short: 'n' },
      'stage': { type: 'string' },
      'realm': { type: 'string' },
      'top': { type: 'string' },
      'run': { type: 'string' },
      'heap': { type: 'boolean', default: false },
      'snapshots': { type: 'string' },
      'json': { type: 'boolean', default: false },
      'ignore-load': { type: 'boolean', default: false },
      'lock-wait': { type: 'string' },
      'seed': { type: 'string' },
      'until': { type: 'string' },
      'http2': { type: 'boolean', default: false },
      'service-worker': { type: 'boolean', default: false },
      'cpu-throttle': { type: 'string' },
      'offline': { type: 'boolean', default: false },
      'edge': { type: 'string' },
      'telemetry': { type: 'boolean', default: false },
      'channel': { type: 'string' },
      'help': { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command] = positionals;
  const cpuThrottle =
    values['cpu-throttle'] === undefined ? undefined : integer(values['cpu-throttle'], 1, 'cpu-throttle');
  const conditions: Conditions = {
    ...(values.until ? { until: values.until } : {}),
    ...(values.http2 ? { http2: true } : {}),
    ...(values['service-worker'] ? { serviceWorker: true } : {}),
    ...(cpuThrottle && cpuThrottle > 1 ? { cpuThrottle } : {}),
    ...(values.offline ? { offline: true } : {}),
    ...(values.edge ? { edge: values.edge } : {}),
    ...(values.telemetry ? { telemetry: derivePorts(workspaceRoot()).telemetry } : {}),
    ...(values.channel ? { channel: channelOf(values.channel) } : {}),
  };
  const common = {
    target: values.target,
    scenario: values.scenario,
    conditions,
    ignoreLoad: values['ignore-load'],
    lockWaitMinutes: integer(values['lock-wait'], 60, 'lock-wait'),
  };

  if (values.help || !command || command === 'help') {
    process.stdout.write(HELP);
    return 0;
  }
  switch (command) {
    case 'doctor':
      return doctor({ target: values.target });
    case 'run':
      return runCommand({
        ...common,
        iterations: Math.max(1, Math.round(integer(values.iterations, 3, 'iterations'))),
        snapshots: values.snapshots,
      });
    case 'compare': {
      if (!values.base) {
        throw new HarnessError('compare needs --base <ref> (HEAD for an A/A run)');
      }
      const threshold = values.threshold === undefined ? undefined : integer(values.threshold, 0, 'threshold') / 100;
      return compare({
        ...common,
        base: values.base,
        metrics: values.metric ?? [],
        threshold,
        minRounds: integer(values['min-rounds'], 6, 'min-rounds'),
        maxRounds: integer(values['max-rounds'], 12, 'max-rounds'),
        maxMinutes: integer(values['max-minutes'], 60, 'max-minutes'),
        seed: integer(values.seed, 1, 'seed'),
        json: values.json,
        checks: values.check ?? [],
        allowHarnessChange: values['allow-harness-change'],
      });
    }
    case 'summarize':
      return summarize({
        run: positionals[1] ?? values.run,
        stage: values.stage,
        realm: values.realm,
        top: Math.max(1, Math.round(integer(values.top, 30, 'top'))),
        heap: values.heap,
      });
    case 'expand': {
      const handle = positionals[1];
      if (!handle) {
        throw new HarnessError('expand needs a handle from `pnpm perf summarize`, e.g. h3');
      }
      return expand({ handle, run: values.run });
    }
    case 'relay': {
      return relay({
        attach: integer(values.attach, 9222, 'attach'),
        port: integer(values.port, RELAY_PORT, 'port'),
      });
    }
    case 'capture': {
      if (!values.attach) {
        throw new HarnessError(
          'capture needs --attach <port>: the remote debugging port of the browser running the app (for your own Chrome, turn on chrome://inspect/#remote-debugging and pass 9222)',
        );
      }
      return capture({
        target: values.target,
        attach: integer(values.attach, 0, 'attach'),
        seconds: integer(values.seconds, 20, 'seconds'),
        url: values.url,
        reload: values.reload,
        dist: values.dist,
        top: Math.max(1, Math.round(integer(values.top, 30, 'top'))),
      });
    }
    case 'scenario': {
      const [, verb, name] = positionals;
      if (!name || (verb !== 'new' && verb !== 'check')) {
        throw new HarnessError('usage: pnpm perf scenario new <name> --reproduces <text> | scenario check <name>');
      }
      if (verb === 'new') {
        if (!values.reproduces) {
          throw new HarnessError('scenario new needs --reproduces "<what the field report said, in one line>"');
        }
        return scenarioNew({ target: values.target, scenario: name, reproduces: values.reproduces });
      }
      return scenarioCheck({
        target: values.target,
        scenario: name,
        capture: values.capture,
        inject: values.inject,
        rounds: Math.max(3, Math.round(integer(values.rounds, 6, 'rounds'))),
        seed: integer(values.seed, 1, 'seed'),
        conditions,
        ignoreLoad: values['ignore-load'],
        lockWaitMinutes: integer(values['lock-wait'], 60, 'lock-wait'),
      });
    }
    case 'gate':
      return gate({ target: values.target });
    case 'freeze':
      return freeze({ target: values.target });
    case 'thaw':
      return thaw();
    case 'ledger': {
      const rows = readLedger(workspaceRoot()).slice(-Math.max(1, integer(values.iterations, 10, 'n')));
      process.stdout.write(
        rows
          .map(
            ({ time, command: ran, head, verdict, summary, dir }) =>
              `${time.slice(0, 16)}  ${ran.padEnd(14)} ${head.padEnd(18)} ${verdict.padEnd(13)} ${summary}  ${dir}`,
          )
          .join('\n') + (rows.length > 0 ? '\n' : 'no measurements yet\n'),
      );
      return 0;
    }
    default:
      throw new HarnessError(`unknown command "${command}"; pnpm perf help lists them`);
  }
};

installInterruptHandlers();
main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    const usage = error instanceof HarnessError || errorCode(error)?.startsWith('ERR_PARSE_ARGS');
    process.stderr.write(
      error instanceof Error
        ? `perf: ${usage ? error.message : (error.stack ?? error.message)}\n`
        : `perf: ${String(error)}\n`,
    );
    process.exit(4);
  },
);
