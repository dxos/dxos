//
// Copyright 2026 DXOS.org
//

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { type TargetKind } from './types.ts';

/**
 * Minimal CDP client over one target's websocket.
 *
 * Raw rather than Playwright's `newCDPSession`, because that wrapper can only reach the page and
 * its dedicated workers — it cannot attach to a SHARED worker, which is where ECHO, automerge and
 * the whole database live. Measuring a DXOS flow through Playwright's CDP alone therefore reports
 * the renderer and silently omits the process that does the work.
 *
 * Adopted from `composer-app/scripts/memory/measure.mjs`, which hit the same wall first.
 */
type Pending = {
  /** The session the request went to; absent for the socket's own target. */
  sessionId?: string;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
};

/** One websocket and its bookkeeping, shared by the browser connection and every session over it. */
type Transport = {
  readonly ws: WebSocket;
  nextId: number;
  readonly pending: Map<number, Pending>;
  /** Keyed by session id (empty for the socket's own target) and method. */
  readonly listeners: Map<string, Set<(params: any) => void>>;
};

const listenerKey = (sessionId: string | undefined, method: string): string => `${sessionId ?? ''}|${method}`;

export class Cdp {
  readonly #transport: Transport;
  /** Set for a target reached through the browser socket (`Target.attachToTarget` with `flatten`). */
  readonly #sessionId: string | undefined;

  private constructor(transport: Transport, sessionId?: string) {
    this.#transport = transport;
    this.#sessionId = sessionId;
  }

  static async connect(wsUrl: string, { timeoutMs }: { timeoutMs?: number } = {}): Promise<Cdp> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      const timer =
        timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              ws.close();
              reject(new Error(`CDP connect timed out: ${wsUrl}`));
            }, timeoutMs);
      ws.addEventListener('open', () => (clearTimeout(timer), resolve()), { once: true });
      ws.addEventListener('error', () => (clearTimeout(timer), reject(new Error(`CDP connect failed: ${wsUrl}`))), {
        once: true,
      });
    });
    const transport: Transport = { ws, nextId: 0, pending: new Map(), listeners: new Map() };

    // Otherwise every in-flight request awaits a socket, or a session, that will never answer.
    const fail = (reason: string, isAffected: (request: Pending) => boolean = () => true) => {
      for (const [id, request] of transport.pending) {
        if (isAffected(request)) {
          transport.pending.delete(id);
          clearTimeout(request.timer);
          request.reject(new Error(reason));
        }
      }
    };
    ws.addEventListener('close', () => fail('CDP socket closed'));
    ws.addEventListener('error', () => fail('CDP socket error'));
    ws.addEventListener('message', ({ data }) => {
      const message = JSON.parse(String(data));
      const pending = message.id != null ? transport.pending.get(message.id) : undefined;
      if (pending) {
        transport.pending.delete(message.id);
        clearTimeout(pending.timer);
        message.error ? pending.reject(new Error(String(message.error.message))) : pending.resolve(message.result);
      } else if (message.method) {
        if (message.method === 'Target.detachedFromTarget') {
          fail('CDP session detached', ({ sessionId }) => sessionId === message.params.sessionId);
        }
        for (const listener of transport.listeners.get(listenerKey(message.sessionId, message.method)) ?? []) {
          listener(message.params);
        }
      }
    });
    return new Cdp(transport);
  }

  /**
   * Attaches to a target over this (browser) socket. Chrome's in-browser remote debugging switch
   * (`chrome://inspect/#remote-debugging`) serves no per-target sockets and asks the user to approve
   * every connection, so all of a capture's realms share the one approved socket.
   */
  async attachToTarget(targetId: string, { timeoutMs }: { timeoutMs?: number } = {}): Promise<Cdp> {
    const { sessionId } = await this.send<{ sessionId: string }>(
      'Target.attachToTarget',
      { targetId, flatten: true },
      { timeoutMs },
    );
    return this.session(sessionId);
  }

  /** A session over this socket, such as one `Target.attachedToTarget` announces under auto-attach. */
  session(sessionId: string): Cdp {
    return new Cdp(this.#transport, sessionId);
  }

  /**
   * Sends a command and resolves with its result.
   *
   * The readyState guard is load-bearing rather than defensive: Node's global `WebSocket` SILENTLY
   * ignores `send()` once the socket is closing or closed, so a request enqueued after the `close`
   * listener has already drained the pending map would never settle — and `trySend` has no timeout, so
   * the awaiting stage would hang until playwright's outer budget aborted the whole flow. A target
   * that disappears between `refreshTargets` and a read is exactly that case.
   *
   * `timeoutMs` rejects a command the target accepts but never answers (a shared worker leaves
   * `HeapProfiler.collectGarbage` pending forever) and drops it from the pending map, so an unanswered
   * request on a session kept across stages is not retained for the rest of the run.
   */
  send<T = any>(
    method: string,
    params: Record<string, unknown> = {},
    { timeoutMs }: { timeoutMs?: number } = {},
  ): Promise<T> {
    const { ws, pending } = this.#transport;
    if (ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP socket is not open (readyState ${ws.readyState})`));
    }
    const id = ++this.#transport.nextId;
    return new Promise<T>((resolve, reject) => {
      const timer =
        timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              pending.delete(id);
              reject(new Error(`CDP ${method} timed out after ${timeoutMs} ms`));
            }, timeoutMs);
      pending.set(id, { sessionId: this.#sessionId, resolve, reject, timer });
      try {
        ws.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(this.#sessionId === undefined ? {} : { sessionId: this.#sessionId }),
          }),
        );
      } catch (error) {
        // Removed before rejecting, so a later drain cannot settle it twice.
        pending.delete(id);
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /** Send and swallow — for domains a given target type does not implement, and timeouts. */
  async trySend<T = any>(
    method: string,
    params: Record<string, unknown> = {},
    options: { timeoutMs?: number } = {},
  ): Promise<T | undefined> {
    try {
      return await this.send<T>(method, params, options);
    } catch {
      return undefined;
    }
  }

  on(method: string, fn: (params: any) => void): void {
    const key = listenerKey(this.#sessionId, method);
    const existing = this.#transport.listeners.get(key);
    if (existing) {
      existing.add(fn);
    } else {
      this.#transport.listeners.set(key, new Set([fn]));
    }
  }

  off(method: string, fn: (params: any) => void): void {
    this.#transport.listeners.get(listenerKey(this.#sessionId, method))?.delete(fn);
  }

  /** Closes the socket, or for a session detaches it and leaves the shared socket open. */
  close(): void {
    if (this.#sessionId === undefined) {
      this.#transport.ws.close();
      return;
    }
    const { ws, nextId } = this.#transport;
    if (ws.readyState === WebSocket.OPEN) {
      this.#transport.nextId = nextId + 1;
      ws.send(
        JSON.stringify({ id: nextId + 1, method: 'Target.detachFromTarget', params: { sessionId: this.#sessionId } }),
      );
    }
  }
}

export type TargetInfo = {
  id: string;
  type: string;
  url: string;
  title: string;
  webSocketDebuggerUrl?: string;
};

const MEASURED: readonly TargetKind[] = ['page', 'shared_worker', 'worker', 'service_worker'];

const isMeasured = (type: string): type is TargetKind => MEASURED.some((kind) => kind === type);

/** Where Chrome-family browsers keep their profiles, whose `DevToolsActivePort` names the browser socket. */
const profileRoots = (): string[] => {
  const home = homedir();
  switch (process.platform) {
    case 'darwin':
      return [
        'Google/Chrome',
        'Google/Chrome Beta',
        'Google/Chrome Canary',
        'Chromium',
        'BraveSoftware/Brave-Browser',
      ].map((dir) => path.join(home, 'Library/Application Support', dir));
    case 'win32': {
      const local = process.env.LOCALAPPDATA ?? path.join(home, 'AppData/Local');
      return [
        'Google/Chrome/User Data',
        'Google/Chrome Beta/User Data',
        'Google/Chrome SxS/User Data',
        'Chromium/User Data',
      ].map((dir) => path.join(local, dir));
    }
    default:
      return ['google-chrome', 'google-chrome-beta', 'google-chrome-unstable', 'chromium'].map((dir) =>
        path.join(home, '.config', dir),
      );
  }
};

/**
 * The browser socket of a Chrome whose remote debugging was switched on at `chrome://inspect/#remote-debugging`.
 * That switch serves no `/json/*` endpoints; Chrome writes the port and socket path to `DevToolsActivePort` instead.
 */
export const activePortEndpoint = (port: number): string | undefined => {
  for (const root of profileRoots()) {
    let contents: string;
    try {
      contents = readFileSync(path.join(root, 'DevToolsActivePort'), 'utf8');
    } catch {
      continue;
    }
    const [listening, socketPath] = contents.trim().split('\n');
    if (Number(listening) === port && socketPath?.startsWith('/devtools/browser/')) {
      return `ws://127.0.0.1:${port}${socketPath}`;
    }
  }
  return undefined;
};

const fetchJson = async <T>(url: string): Promise<T | undefined> => {
  const response = await fetch(url).catch(() => undefined);
  if (!response?.ok) {
    return undefined;
  }
  const body: T = await response.json();
  return body;
};

/** Generous: the first connection waits for the user to click Allow in Chrome. */
const APPROVAL_TIMEOUT_MS = 120_000;

/** One approved browser socket per port, for the whole process; each new socket would ask the user again. */
const browserSockets = new Map<number, Promise<Cdp>>();

/**
 * The browser socket of `port`: the one its `/json/version` names (`pnpm perf relay` serves only that), else the one a
 * Chrome profile's `DevToolsActivePort` names.
 */
const browserSocketEndpoint = async (port: number): Promise<string | undefined> => {
  const version = await fetchJson<{ webSocketDebuggerUrl?: string }>(`http://127.0.0.1:${port}/json/version`);
  return version?.webSocketDebuggerUrl ?? activePortEndpoint(port);
};

const browserSocket = (port: number): Promise<Cdp> => {
  const existing = browserSockets.get(port);
  if (existing) {
    return existing;
  }
  const socket = (async () => {
    const endpoint = await browserSocketEndpoint(port);
    if (!endpoint) {
      throw new Error(
        `port ${port} serves no /json/list and no Chrome profile's DevToolsActivePort names it; turn on remote debugging at chrome://inspect/#remote-debugging, or run pnpm perf relay`,
      );
    }
    if (!endpoint.includes('/devtools/browser/relay')) {
      process.stderr.write(`connecting to ${endpoint}: click Allow in Chrome if it asks (pnpm perf relay asks once)\n`);
    }
    return Cdp.connect(endpoint, { timeoutMs: APPROVAL_TIMEOUT_MS });
  })();
  browserSockets.set(port, socket);
  socket.catch(() => browserSockets.delete(port));
  return socket;
};

/** Closes the shared browser socket of `port`, if one was opened; sessions over it end with it. */
export const closeBrowserSocket = async (port: number): Promise<void> => {
  const socket = browserSockets.get(port);
  browserSockets.delete(port);
  (await socket?.catch(() => undefined))?.close();
};

type BrowserTargetInfo = { targetId: string; type: string; url: string; title: string };

/**
 * Targets worth measuring: from the debug port's HTTP endpoint when it has one (a browser started with
 * `--remote-debugging-port`), else from the browser socket of Chrome's in-browser switch.
 */
export const listTargets = async (port: number): Promise<TargetInfo[]> => {
  const listed = await fetchJson<TargetInfo[]>(`http://127.0.0.1:${port}/json/list`);
  if (listed) {
    return listed.filter((target) => isMeasured(target.type) && target.webSocketDebuggerUrl);
  }
  const browser = await browserSocket(port);
  const { targetInfos } = await browser.send<{ targetInfos: BrowserTargetInfo[] }>('Target.getTargets');
  return targetInfos
    .filter((target) => isMeasured(target.type))
    .map(({ targetId, type, url, title }) => ({ id: targetId, type, url, title }));
};

/** The browser-level target, which is the only one that answers `SystemInfo.*`. */
export const browserEndpoint = async (port: number): Promise<string> => {
  const version = await fetchJson<{ webSocketDebuggerUrl: string }>(`http://127.0.0.1:${port}/json/version`);
  const endpoint = version?.webSocketDebuggerUrl ?? activePortEndpoint(port);
  if (!endpoint) {
    throw new Error(`no browser endpoint on port ${port}`);
  }
  return endpoint;
};

/**
 * Stable short name for a target, so rows join across iterations and runs.
 *
 * Shared workers are keyed by script filename rather than full URL: the URL carries a cache-busting
 * query in dev and a content hash in production, either of which would make every run's columns
 * unique and the trend unjoinable.
 */
export const targetName = (target: TargetInfo): string => {
  if (target.type === 'page') {
    return 'page';
  }
  const file = target.url.split('?')[0].split('/').pop() ?? target.id;
  return `${target.type}:${file.replace(/-[0-9a-f]{8,}\./, '.')}`;
};

/** A connected target, with the domains the collectors need already enabled. */
export type Attached = {
  info: TargetInfo;
  name: string;
  kind: TargetKind;
  cdp: Cdp;
  /**
   * Whether this realm has the `Performance` domain, which only a page does.
   *
   * Verified, not assumed: `Performance.enable` answers `'Performance.enable' wasn't found` on
   * every worker target, so `Performance.getMetrics` cannot attribute worker CPU and a caller that
   * reads it per realm would record zeros that look like an idle worker. Worker CPU comes from the
   * sampling profiler instead (`collectors/profiler.ts`).
   */
  hasPerformanceDomain: boolean;
};

/** Ample for a live realm to answer; a target still listed while it shuts down may never answer. */
const ATTACH_TIMEOUT_MS = 10_000;

const attach = async (port: number, info: TargetInfo): Promise<Attached | undefined> => {
  const { type, webSocketDebuggerUrl } = info;
  if (!isMeasured(type)) {
    return undefined;
  }
  try {
    // A target listed without a socket of its own was listed over the browser socket, and is reached through it.
    const cdp = webSocketDebuggerUrl
      ? await Cdp.connect(webSocketDebuggerUrl, { timeoutMs: ATTACH_TIMEOUT_MS })
      : await (await browserSocket(port)).attachToTarget(info.id, { timeoutMs: ATTACH_TIMEOUT_MS });
    // Every measured realm answers `Runtime.evaluate`; one that does not would hang every later read.
    const alive = await cdp.trySend('Runtime.evaluate', { expression: '0' }, { timeoutMs: ATTACH_TIMEOUT_MS });
    if (alive === undefined) {
      cdp.close();
      return undefined;
    }
    await cdp.trySend('HeapProfiler.enable', {}, { timeoutMs: ATTACH_TIMEOUT_MS });
    const performance = await cdp.trySend('Performance.enable', {}, { timeoutMs: ATTACH_TIMEOUT_MS });
    return {
      info,
      name: targetName(info),
      kind: type,
      cdp,
      hasPerformanceDomain: performance !== undefined,
    };
  } catch {
    // A target that went away between enumeration and connect is not a measurement failure.
    return undefined;
  }
};

/** Which of the measured targets a run attaches to. */
export type TargetFilter = (target: TargetInfo) => boolean;

/**
 * Reconciles the attached set against the targets that exist now, keeping live sessions open.
 *
 * Sessions are long-lived rather than reopened per stage because the profiler and the screencast
 * are stateful across boundaries — closing their socket would discard the in-flight profile. But
 * the SET must still be refreshed: a shared worker can start, hibernate or be replaced mid-flow,
 * and one that appears during stage 2 has to be measured for stage 3.
 */
export const refreshTargets = async (
  port: number,
  attached: Attached[],
  include: TargetFilter = () => true,
): Promise<Attached[]> => {
  const targets = (await listTargets(port)).filter(include);
  const live = new Set(targets.map((target) => target.id));

  const kept: Attached[] = [];
  for (const existing of attached) {
    if (live.has(existing.info.id)) {
      kept.push(existing);
    } else {
      existing.cdp.close();
    }
  }

  const known = new Set(kept.map((existing) => existing.info.id));
  for (const info of targets) {
    if (known.has(info.id)) {
      continue;
    }
    const session = await attach(port, info);
    if (session) {
      kept.push(session);
    }
  }
  return kept;
};

/** First attachment for a run. */
export const attachAll = (port: number, include?: TargetFilter): Promise<Attached[]> =>
  refreshTargets(port, [], include);

/** Closes every session in the set; the run's own teardown. */
export const detachAll = (attached: Attached[]): void => {
  for (const { cdp } of attached) {
    cdp.close();
  }
};
