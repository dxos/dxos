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
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as IssueMarkdown from './IssueMarkdown.ts';
import * as Issues from './Issues.ts';
import * as IssueSync from './IssueSync.ts';

/**
 * `code-index issue …`: the tracker the web UI's "Submit issue" files into, read and closed from a
 * terminal. `show` writes the screenshot to a file and prints its path, so an agent can open it.
 * Without the local database (a cloud run) every verb works on the committed markdown mirror instead.
 */

const jsonFlag = Flag.Boolean('json').pipe(Flag.withDefault(false), Flag.withDescription('Emit JSON.'));

const idArgument = Argument.String('id').pipe(Argument.withDescription('The issue, as C-12 or 12.'));

type Store = 'sqlite' | 'md';

/** `CODE_INDEX_ISSUES_STORE` picks; otherwise the database where one exists, since that is where the UI files. */
const store = (): Effect.Effect<Store, Issues.IssuesError> => {
  const chosen = process.env.CODE_INDEX_ISSUES_STORE;
  if (chosen === 'sqlite' || chosen === 'md') {
    return Effect.succeed(chosen);
  }
  if (chosen) {
    return Effect.fail(new Issues.IssuesError({ message: `CODE_INDEX_ISSUES_STORE is ${chosen}; use md or sqlite` }));
  }
  return Effect.succeed(Issues.exists() ? 'sqlite' : 'md');
};

const withIssues = <A>(body: (issues: Issues.Api) => Effect.Effect<A, Issues.IssuesError>) =>
  Effect.scoped(
    Effect.flatMap(store(), (chosen) =>
      chosen === 'md' ? body(IssueMarkdown.open()) : Effect.flatMap(Issues.open(), body),
    ),
  );

const age = (ms: number): string => {
  const minutes = Math.round((Date.now() - ms) / 60_000);
  return minutes < 60
    ? `${minutes}m`
    : minutes < 48 * 60
      ? `${Math.round(minutes / 60)}h`
      : `${Math.round(minutes / 1440)}d`;
};

const firstLine = (text: string): string => text.split('\n')[0].slice(0, 100);

const notFound = (id: string) => new Issues.IssuesError({ message: `No issue ${id}` });

const list = Command.make(
  'list',
  {
    all: Flag.Boolean('all').pipe(
      Flag.withDefault(false),
      Flag.withDescription('Include closed issues; blocked ones are always listed.'),
    ),
    json: jsonFlag,
  },
  ({ all, json }) =>
    withIssues((issues) =>
      Effect.gen(function* () {
        const found = yield* issues.list({ all });
        if (json) {
          return yield* Console.log(JSON.stringify(found, null, 2));
        }
        yield* Console.log(
          found.length === 0
            ? all
              ? 'No issues.'
              : 'No open or blocked issues.'
            : found
                .map(
                  (issue) =>
                    `${issue.id.padEnd(6)} ${issue.status.padEnd(7)} ${age(issue.created).padStart(4)}  ${firstLine(issue.text)}`,
                )
                .join('\n'),
        );
      }),
    ),
).pipe(Command.withDescription('List issues, newest first.'));

const show = Command.make('show', { id: idArgument, json: jsonFlag }, ({ id, json }) =>
  withIssues((issues) =>
    Effect.gen(function* () {
      const issue = yield* issues.get(id);
      if (!issue) {
        return yield* Effect.fail(notFound(id));
      }
      const bytes = yield* issues.screenshot(id);
      const discussion = yield* issues.comments(id);
      const screenshot = bytes
        ? join(tmpdir(), `code-index-${issue.id}.${issue.screenshotType === 'image/png' ? 'png' : 'jpg'}`)
        : undefined;
      if (screenshot && bytes) {
        yield* Effect.tryPromise({
          try: () => writeFile(screenshot, bytes),
          catch: (cause) => new Issues.IssuesError({ message: `Cannot write ${screenshot}`, cause }),
        });
      }
      const pretty = (value: string) => {
        try {
          return JSON.stringify(JSON.parse(value), null, 2);
        } catch {
          return value;
        }
      };
      if (json) {
        return yield* Console.log(
          JSON.stringify(
            {
              ...issue,
              state: JSON.parse(issue.state),
              metadata: JSON.parse(issue.metadata),
              screenshot,
              comments: discussion,
            },
            null,
            2,
          ),
        );
      }
      yield* Console.log(
        [
          `${issue.id} · ${issue.status} · ${new Date(issue.created).toISOString()}`,
          '',
          issue.text,
          '',
          ...(issue.resolution ? [`Resolution: ${issue.resolution}`, ''] : []),
          ...(discussion.length > 0
            ? [
                'Comments:',
                ...discussion.map(
                  (entry) => `  ${new Date(entry.created).toISOString()} ${entry.author}: ${entry.text}`,
                ),
                '',
              ]
            : []),
          `Screenshot: ${screenshot ?? 'none'}`,
          '',
          'State:',
          pretty(issue.state),
          '',
          'Metadata:',
          pretty(issue.metadata),
        ].join('\n'),
      );
    }),
  ),
).pipe(Command.withDescription('Print an issue, and write its screenshot to a file.'));

const authorFlag = Flag.String('author').pipe(
  Flag.withDefault('claude'),
  Flag.withDescription('Who is writing: the agent by default.'),
);

/** Moves an issue to `status`; the note joins its discussion, and closing keeps it as the resolution too. */
const setStatus = (name: 'close' | 'reopen' | 'block', status: Issues.Status, description: string) =>
  Command.make(
    name,
    {
      id: idArgument,
      note: Flag.String('note').pipe(Flag.withDescription('What was done, or what it waits on.'), Flag.optional),
      author: authorFlag,
    },
    ({ id, note, author }) =>
      withIssues((issues) =>
        Effect.gen(function* () {
          const text = Option.getOrUndefined(note);
          const updated = yield* issues.setStatus(id, status, status === 'closed' ? text : undefined);
          if (!updated) {
            return yield* Effect.fail(notFound(id));
          }
          if (text) {
            yield* issues.comment(id, { author, text });
          }
          yield* Console.log(`${Issues.formatId(Issues.parseId(id) ?? 0)} ${status}`);
        }),
      ),
  ).pipe(Command.withDescription(description));

const comment = Command.make(
  'comment',
  { id: idArgument, text: Argument.String('text'), author: authorFlag },
  ({ id, text, author }) =>
    withIssues((issues) =>
      Effect.gen(function* () {
        if (!(yield* issues.comment(id, { author, text }))) {
          return yield* Effect.fail(notFound(id));
        }
        yield* Console.log(`Commented on ${Issues.formatId(Issues.parseId(id) ?? 0)}`);
      }),
    ),
).pipe(Command.withDescription("Add to an issue's discussion."));

const create = Command.make('new', { text: Argument.String('text'), author: authorFlag }, ({ text, author }) =>
  withIssues((issues) =>
    Effect.gen(function* () {
      const issue = yield* issues.submit({ text, state: '{}', metadata: JSON.stringify({ source: 'cli', author }) });
      yield* Console.log(`${issue.id} open`);
    }),
  ),
).pipe(Command.withDescription('File an issue from the terminal.'));

const sync = Command.make('sync', {}, () =>
  Effect.scoped(
    Effect.gen(function* () {
      const result = yield* IssueSync.sync(yield* Issues.open(), IssueMarkdown.open());
      yield* Console.log(
        result.changes.length === 0
          ? `In sync: ${Issues.defaultDir()} and ${IssueMarkdown.defaultDir()}.`
          : result.changes.map(IssueSync.describe).join('\n'),
      );
    }),
  ),
).pipe(
  Command.withDescription(
    'Merge the local database and the committed markdown issues both ways; commit the markdown afterwards.',
  ),
);

export const command = Command.make('issue').pipe(
  Command.withDescription(
    `Issues filed from the web UI's command menu (Cmd+Shift+P), kept in ${Issues.defaultDir()} and mirrored as markdown in ${IssueMarkdown.defaultDir()}.`,
  ),
  Command.withSubcommands([
    list,
    show,
    setStatus('close', 'closed', 'Close an issue, with a note on the fix.'),
    setStatus('reopen', 'open', 'Reopen a closed or blocked issue.'),
    setStatus('block', 'blocked', 'Mark an issue as waiting on a decision, with a note on what.'),
    comment,
    create,
    sync,
  ]),
);
