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

import * as Reports from './Reports.ts';

/**
 * `code-index report …`: the tracker the web UI's "Submit report" files into, read and closed from a
 * terminal. `show` writes the screenshot to a file and prints its path, so an agent can open it.
 */

const jsonFlag = Flag.Boolean('json').pipe(Flag.withDefault(false), Flag.withDescription('Emit JSON.'));

const idArgument = Argument.String('id').pipe(Argument.withDescription('The report, as C-12 or 12.'));

const withReports = <A>(body: (reports: Reports.Api) => Effect.Effect<A, Reports.ReportsError>) =>
  Effect.scoped(Effect.flatMap(Reports.open(), body));

const age = (ms: number): string => {
  const minutes = Math.round((Date.now() - ms) / 60_000);
  return minutes < 60
    ? `${minutes}m`
    : minutes < 48 * 60
      ? `${Math.round(minutes / 60)}h`
      : `${Math.round(minutes / 1440)}d`;
};

const firstLine = (text: string): string => text.split('\n')[0].slice(0, 100);

const notFound = (id: string) => new Reports.ReportsError({ message: `No report ${id}` });

const list = Command.make(
  'list',
  {
    all: Flag.Boolean('all').pipe(
      Flag.withDefault(false),
      Flag.withDescription('Include closed reports; blocked ones are always listed.'),
    ),
    json: jsonFlag,
  },
  ({ all, json }) =>
    withReports((reports) =>
      Effect.gen(function* () {
        const found = yield* reports.list({ all });
        if (json) {
          return yield* Console.log(JSON.stringify(found, null, 2));
        }
        yield* Console.log(
          found.length === 0
            ? all
              ? 'No reports.'
              : 'No open or blocked reports.'
            : found
                .map(
                  (report) =>
                    `${report.id.padEnd(6)} ${report.status.padEnd(7)} ${age(report.created).padStart(4)}  ${firstLine(report.text)}`,
                )
                .join('\n'),
        );
      }),
    ),
).pipe(Command.withDescription('List reports, newest first.'));

const show = Command.make('show', { id: idArgument, json: jsonFlag }, ({ id, json }) =>
  withReports((reports) =>
    Effect.gen(function* () {
      const report = yield* reports.get(id);
      if (!report) {
        return yield* Effect.fail(notFound(id));
      }
      const bytes = yield* reports.screenshot(id);
      const discussion = yield* reports.comments(id);
      const screenshot = bytes
        ? join(tmpdir(), `code-index-${report.id}.${report.screenshotType === 'image/png' ? 'png' : 'jpg'}`)
        : undefined;
      if (screenshot && bytes) {
        yield* Effect.tryPromise({
          try: () => writeFile(screenshot, bytes),
          catch: (cause) => new Reports.ReportsError({ message: `Cannot write ${screenshot}`, cause }),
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
              ...report,
              state: JSON.parse(report.state),
              metadata: JSON.parse(report.metadata),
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
          `${report.id} · ${report.status} · ${new Date(report.created).toISOString()}`,
          '',
          report.text,
          '',
          ...(report.resolution ? [`Resolution: ${report.resolution}`, ''] : []),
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
          pretty(report.state),
          '',
          'Metadata:',
          pretty(report.metadata),
        ].join('\n'),
      );
    }),
  ),
).pipe(Command.withDescription('Print a report, and write its screenshot to a file.'));

const authorFlag = Flag.String('author').pipe(
  Flag.withDefault('claude'),
  Flag.withDescription('Who is writing: the agent by default.'),
);

/** Moves a report to `status`; the note joins its discussion, and closing keeps it as the resolution too. */
const setStatus = (name: 'close' | 'reopen' | 'block', status: Reports.Status, description: string) =>
  Command.make(
    name,
    {
      id: idArgument,
      note: Flag.String('note').pipe(Flag.withDescription('What was done, or what it waits on.'), Flag.optional),
      author: authorFlag,
    },
    ({ id, note, author }) =>
      withReports((reports) =>
        Effect.gen(function* () {
          const text = Option.getOrUndefined(note);
          const updated = yield* reports.setStatus(id, status, status === 'closed' ? text : undefined);
          if (!updated) {
            return yield* Effect.fail(notFound(id));
          }
          if (text) {
            yield* reports.comment(id, { author, text });
          }
          yield* Console.log(`${Reports.formatId(Reports.parseId(id) ?? 0)} ${status}`);
        }),
      ),
  ).pipe(Command.withDescription(description));

const comment = Command.make(
  'comment',
  { id: idArgument, text: Argument.String('text'), author: authorFlag },
  ({ id, text, author }) =>
    withReports((reports) =>
      Effect.gen(function* () {
        if (!(yield* reports.comment(id, { author, text }))) {
          return yield* Effect.fail(notFound(id));
        }
        yield* Console.log(`Commented on ${Reports.formatId(Reports.parseId(id) ?? 0)}`);
      }),
    ),
).pipe(Command.withDescription("Add to a report's discussion."));

export const command = Command.make('report').pipe(
  Command.withDescription(
    `Reports filed from the web UI's command menu (Cmd+Shift+P), kept in ${Reports.defaultDir()}.`,
  ),
  Command.withSubcommands([
    list,
    show,
    setStatus('close', 'closed', 'Close a report, with a note on the fix.'),
    setStatus('reopen', 'open', 'Reopen a closed or blocked report.'),
    setStatus('block', 'blocked', 'Mark a report as waiting on a decision, with a note on what.'),
    comment,
  ]),
);
