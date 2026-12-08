//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Comment threads on the code of the repository being viewed — not issues about this tool, which
 * `Issues.ts` keeps. Each thread is one markdown file in the repository (`.code-index/comments/T-<n>.md`),
 * so threads travel with the code in git and any session, agent or reviewer reads the same ones.
 *
 * A thread is anchored to a line by the declaration it sits in (its symbol IRI and the line's offset
 * from the declaration's first line) and by the line's text, so it follows the code through edits.
 */

export class ThreadsError extends Data.TaggedError('code-index/ThreadsError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type Status = 'open' | 'resolved';

export type Anchor = {
  /** Repository-relative path of the file. */
  readonly path: string;
  /** The file's line (from 1) when the thread was started. */
  readonly line: number;
  /** The line's text then, to find it again once lines above it change. */
  readonly text: string;
  /** The declaration the line is in, and how far below its first line. */
  readonly symbol?: string;
  readonly offset?: number;
};

export type Message = { readonly created: number; readonly author: string; readonly text: string };

export type Thread = {
  /** `T-<number>`. */
  readonly id: string;
  readonly number: number;
  readonly status: Status;
  readonly created: number;
  readonly updated: number;
  readonly anchor: Anchor;
  /** Oldest first; the first starts the thread. */
  readonly messages: readonly Message[];
};

const PREFIX = 'T-';

export const formatId = (number: number): string => `${PREFIX}${number}`;

/** `T-3`, `t-3` and `3` all name thread 3. */
export const parseId = (id: string): number | undefined => {
  const match = /^(?:t-)?(\d+)$/i.exec(id.trim());
  return match ? Number(match[1]) : undefined;
};

/** Where a repository keeps its threads. */
export const dirOf = (root: string): string => join(root, '.code-index', 'comments');

const HEADING = /^### (\S+) · (.+)$/;

/** A thread as its file holds it: the anchor and status up front, then each message under a heading. */
export const format = (thread: Thread): string => {
  const { anchor } = thread;
  const header = [
    '---',
    `id: ${thread.id}`,
    `status: ${thread.status}`,
    `created: ${new Date(thread.created).toISOString()}`,
    `updated: ${new Date(thread.updated).toISOString()}`,
    `path: ${anchor.path}`,
    `line: ${anchor.line}`,
    ...(anchor.symbol === undefined ? [] : [`symbol: ${anchor.symbol}`]),
    ...(anchor.offset === undefined ? [] : [`offset: ${anchor.offset}`]),
    // JSON, since a line of code may start or end with spaces a plain value would lose.
    `text: ${JSON.stringify(anchor.text)}`,
    '---',
  ];
  const messages = thread.messages.flatMap((message) => [
    '',
    `### ${new Date(message.created).toISOString()} · ${message.author}`,
    '',
    message.text.trim(),
  ]);
  return [...header, ...messages, ''].join('\n');
};

/** Reads a thread file back; `undefined` for one that is not a thread. */
export const parse = (source: string): Thread | undefined => {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source);
  if (!match) {
    return undefined;
  }
  const fields = new Map(
    match[1].split('\n').flatMap((line) => {
      const at = line.indexOf(': ');
      return at > 0 ? [[line.slice(0, at), line.slice(at + 2)] as const] : [];
    }),
  );
  const number = parseId(fields.get('id') ?? '');
  const path = fields.get('path');
  const line = Number(fields.get('line'));
  if (number === undefined || path === undefined || !Number.isFinite(line)) {
    return undefined;
  }
  const decoded: unknown = JSON.parse(fields.get('text') ?? '""');
  const offset = fields.get('offset');
  const symbol = fields.get('symbol');
  const messages: Message[] = [];
  for (const row of match[2].split('\n')) {
    const heading = HEADING.exec(row);
    if (heading) {
      messages.push({ created: Date.parse(heading[1]), author: heading[2], text: '' });
    } else if (messages.length > 0) {
      const last = messages[messages.length - 1];
      messages[messages.length - 1] = { ...last, text: `${last.text}${row}\n` };
    }
  }
  return {
    id: formatId(number),
    number,
    status: fields.get('status') === 'resolved' ? 'resolved' : 'open',
    created: Date.parse(fields.get('created') ?? ''),
    updated: Date.parse(fields.get('updated') ?? ''),
    anchor: {
      path,
      line,
      text: typeof decoded === 'string' ? decoded : '',
      ...(symbol === undefined ? {} : { symbol }),
      ...(offset === undefined ? {} : { offset: Number(offset) }),
    },
    messages: messages.map((message) => ({ ...message, text: message.text.trim() })),
  };
};

/** How far from where it was expected a thread's line is looked for once the code around it moved. */
const SEARCH_RADIUS = 200;

/**
 * The line (from 1) a thread is on in the file as it is now: where its declaration now starts plus its
 * offset, or where it was, if that line still reads the same; otherwise the nearest line that does;
 * otherwise where it was expected, as the best guess left.
 */
export const locate = (anchor: Anchor, lines: readonly string[], declarationLine?: number): number => {
  const expected =
    declarationLine !== undefined && anchor.offset !== undefined ? declarationLine + anchor.offset : anchor.line;
  const wanted = anchor.text.trim();
  const reads = (line: number) => line >= 1 && line <= lines.length && lines[line - 1].trim() === wanted;
  if (wanted === '' || reads(expected)) {
    return expected;
  }
  for (let distance = 1; distance <= SEARCH_RADIUS; distance++) {
    if (reads(expected - distance)) {
      return expected - distance;
    }
    if (reads(expected + distance)) {
      return expected + distance;
    }
  }
  return expected;
};

export interface Api {
  /** Every thread, by number; resolved ones too. */
  readonly list: () => Effect.Effect<Thread[], ThreadsError>;
  readonly get: (id: string) => Effect.Effect<Thread | undefined, ThreadsError>;
  readonly start: (anchor: Anchor, message: Omit<Message, 'created'>) => Effect.Effect<Thread, ThreadsError>;
  /** `undefined` when there is no such thread. */
  readonly reply: (id: string, message: Omit<Message, 'created'>) => Effect.Effect<Thread | undefined, ThreadsError>;
  readonly setStatus: (id: string, status: Status) => Effect.Effect<Thread | undefined, ThreadsError>;
}

const fail = (message: string) => (cause: unknown) => new ThreadsError({ message, cause });

/** The threads of the repository at `root`. */
export const make = (root: string): Api => {
  const dir = dirOf(root);
  const fileOf = (number: number) => join(dir, `${formatId(number)}.md`);

  const list = Effect.tryPromise({
    try: async () => {
      const names = await readdir(dir).catch((error: NodeJS.ErrnoException) =>
        error.code === 'ENOENT' ? [] : Promise.reject(error),
      );
      const threads = await Promise.all(
        names
          .filter((name) => /^T-\d+\.md$/.test(name))
          .map(async (name) => parse(await readFile(join(dir, name), 'utf8'))),
      );
      return threads.filter((thread) => thread !== undefined).sort((left, right) => left.number - right.number);
    },
    catch: fail(`Cannot read the threads in ${dir}`),
  });

  const write = (thread: Thread) =>
    Effect.tryPromise({
      try: async () => {
        await mkdir(dir, { recursive: true });
        await writeFile(fileOf(thread.number), format(thread));
        return thread;
      },
      catch: fail(`Cannot write ${formatId(thread.number)}`),
    });

  const get = (id: string) =>
    Effect.map(list, (threads) => {
      const number = parseId(id);
      return threads.find((thread) => thread.number === number);
    });

  const update = (id: string, change: (thread: Thread, now: number) => Thread) =>
    Effect.flatMap(get(id), (thread) =>
      thread === undefined ? Effect.succeed(undefined) : write(change(thread, Date.now())),
    );

  return {
    list: () => list,
    get,
    start: (anchor, message) =>
      Effect.flatMap(list, (threads) => {
        const now = Date.now();
        const number = Math.max(0, ...threads.map((thread) => thread.number)) + 1;
        return write({
          id: formatId(number),
          number,
          status: 'open',
          created: now,
          updated: now,
          anchor,
          messages: [{ ...message, created: now }],
        });
      }),
    reply: (id, message) =>
      update(id, (thread, now) => ({
        ...thread,
        updated: now,
        messages: [...thread.messages, { ...message, created: now }],
      })),
    setStatus: (id, status) => update(id, (thread, now) => ({ ...thread, status, updated: now })),
  };
};
