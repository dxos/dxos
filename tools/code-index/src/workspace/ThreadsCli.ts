//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Argument from 'effect/cli/Argument';
import * as Command from 'effect/cli/Command';
import * as Flag from 'effect/cli/Flag';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { resolve } from 'node:path';

import * as Crawler from '../Crawler.ts';
import * as Store from '../Store.ts';
import * as CodeThreads from './CodeThreads.ts';
import * as Threads from './Threads.ts';

/**
 * `code-index comments …`: the comment threads on the viewed repository's code, kept as markdown in
 * `<root>/.code-index/comments/`. Separate from `issue`, which tracks this tool itself.
 */

const rootFlag = Flag.String('root').pipe(
  Flag.withDescription('Repository whose threads these are (default: the git root of the working directory).'),
  Flag.optional,
);

const jsonFlag = Flag.Boolean('json').pipe(Flag.withDefault(false), Flag.withDescription('Emit JSON.'));

const authorFlag = Flag.String('author').pipe(
  Flag.withDefault('claude'),
  Flag.withDescription('Who is writing: the agent by default.'),
);

const idArgument = Argument.String('id').pipe(Argument.withDescription('The thread, as T-3 or 3.'));

const rootOf = (root: Option.Option<string>) =>
  Option.match(root, { onNone: () => Crawler.gitRoot(), onSome: (value) => Effect.succeed(resolve(value)) });

const notFound = (id: string) => new Threads.ThreadsError({ message: `No thread ${id}` });

const summary = (thread: Threads.Thread): string =>
  `${thread.id.padEnd(5)} ${thread.status.padEnd(8)} ${thread.anchor.path}:${thread.anchor.line}  ${thread.messages[0]?.text.split('\n')[0].slice(0, 80) ?? ''}`;

const describe = (thread: Threads.Thread): string =>
  [
    `${thread.id} · ${thread.status} · ${thread.anchor.path}:${thread.anchor.line}`,
    `  ${thread.anchor.text.trim()}`,
    ...(thread.anchor.symbol === undefined ? [] : [`  in ${thread.anchor.symbol} (+${thread.anchor.offset ?? 0})`]),
    '',
    ...thread.messages.map(
      (message) => `${new Date(message.created).toISOString()} ${message.author}:\n${message.text}\n`,
    ),
  ].join('\n');

const list = Command.make(
  'list',
  {
    root: rootFlag,
    all: Flag.Boolean('all').pipe(Flag.withDefault(false), Flag.withDescription('Include resolved threads.')),
    path: Flag.String('path').pipe(Flag.withDescription('Only the threads on this file.'), Flag.optional),
    json: jsonFlag,
  },
  ({ root, all, path, json }) =>
    Effect.gen(function* () {
      const threads = yield* Threads.make(yield* rootOf(root)).list();
      const file = Option.getOrUndefined(path);
      const found = threads.filter(
        (thread) => (all || thread.status === 'open') && (file === undefined || thread.anchor.path === file),
      );
      yield* Console.log(
        json
          ? JSON.stringify(found, null, 2)
          : found.length === 0
            ? all
              ? 'No threads.'
              : 'No open threads.'
            : found.map(summary).join('\n'),
      );
    }),
).pipe(Command.withDescription('List comment threads, oldest first.'));

const show = Command.make('show', { root: rootFlag, id: idArgument, json: jsonFlag }, ({ root, id, json }) =>
  Effect.gen(function* () {
    const thread = yield* Threads.make(yield* rootOf(root)).get(id);
    if (!thread) {
      return yield* Effect.fail(notFound(id));
    }
    yield* Console.log(json ? JSON.stringify(thread, null, 2) : describe(thread));
  }),
).pipe(Command.withDescription('Print a thread and every message in it.'));

const add = Command.make(
  'add',
  {
    root: rootFlag,
    store: Flag.String('store').pipe(
      Flag.withDescription('Index to anchor the thread by (default: <root>/node_modules/.code-index).'),
      Flag.optional,
    ),
    at: Argument.String('at').pipe(Argument.withDescription('The line, as path/to/file.ts:12.')),
    text: Argument.String('text'),
    author: authorFlag,
  },
  ({ root, store, at, text, author }) =>
    Effect.gen(function* () {
      const match = /^(.+):(\d+)$/.exec(at);
      if (!match) {
        return yield* Effect.fail(new Threads.ThreadsError({ message: `Expected path:line, not ${at}` }));
      }
      const repo = yield* rootOf(root);
      const dir = Option.match(store, { onNone: () => Crawler.storeDir(repo), onSome: resolve });
      const request = { path: match[1], line: Number(match[2]), text, author };
      // Anchored through the index when it can be opened; a running server holds it, and then the line's
      // text alone finds the thread again.
      const anchored = Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (api) => CodeThreads.make(api, repo).start(request)),
          Store.layer(dir),
        ),
      );
      const thread = yield* anchored.pipe(
        Effect.map((started) => started.id),
        Effect.catch(() =>
          Effect.gen(function* () {
            yield* Console.error(`The index at ${dir} could not be opened; anchoring by the line's text alone.`);
            return yield* CodeThreads.make(undefined, repo)
              .start(request)
              .pipe(Effect.map((started) => started.id));
          }),
        ),
      );
      yield* Console.log(`${thread} open`);
    }),
).pipe(Command.withDescription('Start a thread on a line of code.'));

const reply = Command.make(
  'reply',
  { root: rootFlag, id: idArgument, text: Argument.String('text'), author: authorFlag },
  ({ root, id, text, author }) =>
    Effect.gen(function* () {
      if (!(yield* Threads.make(yield* rootOf(root)).reply(id, { author, text }))) {
        return yield* Effect.fail(notFound(id));
      }
      yield* Console.log(`Replied to ${Threads.formatId(Threads.parseId(id) ?? 0)}`);
    }),
).pipe(Command.withDescription('Add a message to a thread.'));

const setStatus = (name: 'resolve' | 'reopen', status: Threads.Status, description: string) =>
  Command.make(
    name,
    {
      root: rootFlag,
      id: idArgument,
      note: Flag.String('note').pipe(Flag.withDescription('A last message, such as what was done.'), Flag.optional),
      author: authorFlag,
    },
    ({ root, id, note, author }) =>
      Effect.gen(function* () {
        const threads = Threads.make(yield* rootOf(root));
        const text = Option.getOrUndefined(note);
        if (text && !(yield* threads.reply(id, { author, text }))) {
          return yield* Effect.fail(notFound(id));
        }
        if (!(yield* threads.setStatus(id, status))) {
          return yield* Effect.fail(notFound(id));
        }
        yield* Console.log(`${Threads.formatId(Threads.parseId(id) ?? 0)} ${status}`);
      }),
  ).pipe(Command.withDescription(description));

export const command = Command.make('comments').pipe(
  Command.withDescription(
    "Comment threads on the repository's code, kept as markdown in .code-index/comments/ and shown under each card.",
  ),
  Command.withSubcommands([
    list,
    show,
    add,
    reply,
    setStatus('resolve', 'resolved', 'Resolve a thread, with an optional last message.'),
    setStatus('reopen', 'open', 'Reopen a resolved thread.'),
  ]),
);
