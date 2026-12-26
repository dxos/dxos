//
// Copyright 2026 DXOS.org
//

import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Http2ServerRequest, Http2ServerResponse } from 'node:http2';
import * as path from 'node:path';

import { log } from '@dxos/log';

import { DevShellError, Shell } from '#shell';

import { materializeScripts } from './apply-edits-program.ts';
import * as ExecRunner from './exec-runner.ts';
import { resolveRoot, resolveWithin } from './path-scope.ts';

// Raw promises throughout: this module is the node platform boundary (a connect middleware over
// `child_process` and stream callbacks), and an Effect runtime inside a dev-server request handler
// would buy nothing a `Promise` does not already do here.

/** Default wall-clock budget for one script. */
export const DEFAULT_TIMEOUT = 60_000;

/** Ceiling a request's own `timeout` is clamped to, so a caller cannot pin a dev server forever. */
export const MAX_TIMEOUT = 600_000;

/** Per-stream output cap, in characters; beyond this the stream is clipped and `truncated` is set. */
export const MAX_OUTPUT_CHARS = 200_000;

/** A dev server request: browsers use HTTP/2 when the server has TLS. */
export type AnyRequest = IncomingMessage | Http2ServerRequest;
export type AnyResponse = ServerResponse | Http2ServerResponse;

export type MakeOptions = {
  /** Root of every request that names none; a request may name a subdirectory of its root but never escape it. */
  root: string;
  timeout?: number;
  maxTimeout?: number;
  maxOutputChars?: number;
  /** Route to answer on; defaults to {@link Shell.PATH}. */
  path?: string;
  /** Route that serves files under the root; defaults to {@link Shell.FILES_PATH}. */
  filesPath?: string;
  /** Shell binary; defaults to `bash`. */
  shell?: string;
  /** Process that runs the scripts; a vite host prepares one early, other hosts get one started on first request. */
  runner?: ExecRunner.ExecRunner;
};

export type Middleware = ((req: AnyRequest, res: AnyResponse, next: () => void) => Promise<void>) & {
  /** Stops the runner this middleware started or was given. */
  close: () => Promise<void>;
};

/**
 * Connect-style middleware exposing the harness's one verb: run a script, return its result.
 *
 * Hosted by whichever dev server serves the app, so the browser reaches it same-origin — no CORS, and
 * nothing at all in a deployed build. The scripts themselves run in an {@link ExecRunner} process,
 * since a dev server holding more descriptors than macOS's `OPEN_MAX` cannot spawn them itself.
 *
 * The route runs arbitrary shell commands as the developer, which is the point of a coding harness
 * and also its whole risk: mounting it is an explicit opt-in (see `dev-shell-vite-plugin.ts`), and
 * the request checks below exist so *only* the page the developer opened can reach it.
 */
export const make = ({
  root,
  timeout: defaultTimeout = DEFAULT_TIMEOUT,
  maxTimeout = MAX_TIMEOUT,
  maxOutputChars = MAX_OUTPUT_CHARS,
  path = Shell.PATH,
  filesPath = Shell.FILES_PATH,
  shell = 'bash',
  runner = ExecRunner.make(),
}: MakeOptions): Middleware => {
  // Canonicalized once, at mount: every path the host hands out (a request's `cwd`, and the root the
  // editor checks its own paths against) has to be the same shape, or a symlinked root — `/tmp` on
  // macOS — makes every file inside it look like an escape.
  const realRoot = resolveWithin(root);
  const scriptsDir = materializeScripts();
  // Debug, not info: the route mounts in every dev server this plugin is added to, and most sessions
  // never call it — but the mounted root is the first thing to check when a tool misbehaves.
  log.debug('dev shell mounted', { path, root: realRoot, scriptsDir });

  const middleware = async (req: AnyRequest, res: AnyResponse, next: () => void): Promise<void> => {
    const isFiles = req.url?.startsWith(filesPath) ?? false;
    if (req.method !== 'POST' || !(isFiles || req.url?.startsWith(path))) {
      return next();
    }

    // Origin and content-type checks only stop a browser; a server started with `--host` listens on
    // every interface, and any other machine's HTTP client could run scripts here without this.
    if (!isLoopback(req.socket.remoteAddress)) {
      return fail(res, 403, 'shell requests are accepted from this machine only');
    }

    // A JSON content type is not a formality: it is the one request a cross-origin page cannot send
    // without a preflight, and this route answers no preflight — so the browser blocks any caller
    // other than the app itself. `text/plain` would sail straight through as a simple request.
    if (!req.headers['content-type']?.includes('application/json')) {
      return fail(res, 415, 'content-type must be application/json');
    }

    // Belt to the same braces, for a client that is not a browser and sends the header anyway.
    const origin = req.headers.origin;
    if (origin && hostOf(origin) !== hostHeader(req)) {
      return fail(res, 403, 'cross-origin request');
    }

    if (isFiles) {
      return serveFiles(realRoot, req, res);
    }

    let request: Shell.Request;
    try {
      request = JSON.parse(await readBody(req));
    } catch (error) {
      return fail(res, 400, `unparseable request: ${String(error)}`);
    }
    if (typeof request.script !== 'string' || request.script.trim().length === 0) {
      return fail(res, 400, 'script must be a non-empty string');
    }

    let requestRoot: string;
    let cwd: string;
    try {
      requestRoot = resolveRoot(realRoot, request.root);
      cwd = resolveWithin(requestRoot, request.cwd);
    } catch (error) {
      return fail(res, 400, String(error));
    }

    // Bounded metadata only: a script can carry credentials, and its output can carry the contents
    // of any file the developer can read — neither belongs in a log sink.
    log.info('exec', { cwd, scriptLength: request.script.length, hasStdin: request.stdin !== undefined });

    let result: Shell.Result;
    try {
      result = await runner.run({
        script: request.script,
        stdin: request.stdin,
        cwd,
        shell,
        maxOutputChars,
        timeout: clampTimeout(request.timeout, defaultTimeout, maxTimeout),
        env: { [Shell.SCRIPTS_ENV]: scriptsDir, [Shell.ROOT_ENV]: requestRoot },
      });
    } catch (error) {
      // Rejected when the runner cannot start or dies; left unhandled it would end the dev server.
      return fail(res, 500, `could not run the script: ${error instanceof Error ? error.message : String(error)}`);
    }

    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' });
    res.end(JSON.stringify(result));
  };

  return Object.assign(middleware, { close: runner.close });
};

/**
 * One file call under the root. A path that resolves outside it, through `..` or a symlink, is refused, as a `cwd`
 * is; a file being written may not exist yet, so its parent directory is what is checked.
 */
const serveFiles = async (hostRoot: string, req: AnyRequest, res: AnyResponse): Promise<void> => {
  let request: Shell.FilesRequest;
  try {
    request = JSON.parse(await readBody(req));
  } catch (error) {
    return fail(res, 400, `unparseable request: ${String(error)}`);
  }
  if (typeof request.path !== 'string' || request.path.length === 0) {
    return fail(res, 400, 'path must be a non-empty string');
  }
  log.info('files', { op: request.op, path: request.path });

  let root: string;
  try {
    root = resolveRoot(hostRoot, request.root);
  } catch (error) {
    return fail(res, 400, messageOf(error));
  }

  const answer = (body: unknown) => {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' });
    res.end(JSON.stringify(body));
  };
  try {
    switch (request.op) {
      case 'read': {
        const file = resolveWithin(root, request.path);
        return answer({ content: (await fs.readFile(file)).toString('base64') });
      }
      case 'write': {
        const target = path.resolve(root, request.path);
        // Checked before anything is created: `mkdir` on a path that climbs out would make directories outside the root.
        const offset = path.relative(root, target);
        if (offset.startsWith('..') || path.isAbsolute(offset)) {
          return fail(res, 403, 'path is outside the configured root');
        }
        // A symlinked ancestor would redirect `mkdir` outside the root, so the deepest existing one is resolved first.
        let existing = path.dirname(target);
        while (!existsSync(existing)) {
          existing = path.dirname(existing);
        }
        resolveWithin(root, existing);
        await fs.mkdir(path.dirname(target), { recursive: true });
        const directory = resolveWithin(root, path.dirname(target));
        const file = path.join(directory, path.basename(target));
        // The file may itself be a symlink, dangling or not, which `writeFile` would follow out of the root.
        const link = await fs.lstat(file).catch(() => undefined);
        if (link?.isSymbolicLink()) {
          resolveWithin(root, file);
        }
        await fs.writeFile(file, Buffer.from(request.content, 'base64'));
        return answer({});
      }
      case 'list': {
        const directory = resolveWithin(root, request.path);
        const dirents = await fs.readdir(directory, { withFileTypes: true });
        const entries = await Promise.all(
          dirents.map(async (entry): Promise<Shell.FileEntry> => {
            if (entry.isDirectory()) {
              return { name: entry.name, type: 'directory' };
            }
            // A dangling symlink has no size to report; it is listed rather than failing the whole listing.
            const size = await fs.stat(path.join(directory, entry.name)).then(
              (stats) => stats.size,
              () => undefined,
            );
            return { name: entry.name, type: 'file', ...(size !== undefined && { size }) };
          }),
        );
        return answer({ entries });
      }
      default:
        return fail(res, 400, 'op must be read, write or list');
    }
  } catch (error) {
    const missing = error instanceof DevShellError ? !existsSync(path.resolve(root, request.path)) : isNotFound(error);
    return fail(
      res,
      missing ? 404 : error instanceof DevShellError ? 403 : 400,
      missing ? `no such file: ${request.path}` : messageOf(error),
    );
  }
};

const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Whether a peer address is this machine, including the IPv4-mapped IPv6 form. */
export const isLoopback = (address: string | undefined): boolean =>
  address !== undefined && (address === '::1' || /^127\./.test(address) || /^::ffff:127\./.test(address));

/** The host a request was sent to: HTTP/2, which browsers use over TLS, carries it as `:authority` and sends no `host`. */
export const hostHeader = (req: AnyRequest) => req.headers.host ?? req.headers[':authority'];

/** An opaque origin — `null`, from a sandboxed frame — has no host, so it can never match. */
export const hostOf = (origin: string): string | undefined => {
  try {
    return new URL(origin).host;
  } catch {
    return undefined;
  }
};

/**
 * A requested timeout only narrows the host's default.
 *
 * Anything unusable falls back rather than clamping: `Math.min` propagates `NaN` from a malformed
 * request, and `setTimeout(fn, NaN)` fires on the next tick — killing the script instantly and
 * reporting a timeout that never happened.
 */
const clampTimeout = (requested: number | undefined, fallback: number, max: number): number =>
  typeof requested === 'number' && Number.isFinite(requested) && requested > 0 ? Math.min(requested, max) : fallback;

export const fail = (res: AnyResponse, status: number, error: string): void => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error }));
};

export const readBody = (req: AnyRequest): Promise<string> =>
  new Promise((resolve, reject) => {
    // Chunks are concatenated as bytes and decoded once: appending them as strings decodes each
    // independently, so a multi-byte character split across two packets arrives as replacement
    // characters — and an edit payload carries text destined for a file.
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
