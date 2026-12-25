//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schema from 'effect/Schema';

import { type RunSummary } from '../matrix.ts';
import * as QaService from '../QaService.ts';
import { TestKind } from '../report.ts';
import { type TestTotals } from '../totals.ts';
import { failingOf, flakyOf, isGone, matches, readBeginning, readFailures, readResults, readTotals } from './read.ts';
import {
  renderFailure,
  renderFlaky,
  renderHistory,
  renderResult,
  renderRuns,
  renderSuspects,
  renderTotals,
} from './render.ts';

/** Each failing test costs two more calls. */
const DEFAULT_LIMIT = 10;

const RUNS = 10;

export type ReadCommandOptions = {
  command: string | undefined;
  words: readonly string[];
  /** Every branch when absent. */
  branch?: string;
  days: number;
  kind?: string;
  limit?: number;
  json: boolean;
  credentials: Record<string, string | undefined>;
  workspaceRoot: string;
};

class CommandError extends Data.TaggedError('QaCommandError')<{ message: string }> {}

/** What a command found: the data for `--json`, and the same in words. */
type Answer = { data: unknown; lines: readonly string[] };

type Query = Omit<ReadCommandOptions, 'kind' | 'limit' | 'credentials' | 'json' | 'command'> & {
  client: QaService.Reader;
  kind?: TestKind;
  limit: number;
};

const scopeOf = ({ branch, days }: Query): string => `${branch ?? 'every branch'}, last ${days} days`;

const listRuns = ({ client, branch }: Query, limit: number) =>
  Effect.map(client.listRuns({ ...(branch ? { branch } : {}), limit }), ({ runs }) => runs);

/** An empty answer must not read as "nothing fails" when nothing ran. */
const explainNoResults = (query: Query) =>
  Effect.map(query.client.listRuns({ limit: 200 }), ({ runs }) => {
    const branches = [...new Set(runs.map(({ source }) => source.branch ?? 'no branch'))];
    return [
      `No results for ${scopeOf(query)}. This does not mean that the tests pass.`,
      branches.length > 0
        ? `Branches with runs: ${branches.join(', ')}. Use --branch <name> or --all-branches.`
        : 'The service has no runs.',
    ];
  });

const readTests = (query: Query) =>
  Effect.map(readTotals(query.client, query), (totals) => {
    const tests = totals.tests.filter((test) => matches(test, query));
    const [gone, here] = [tests.filter((test) => isGone(test, query.workspaceRoot)), tests].map((list, at) =>
      at === 0 ? list : list.filter((test) => !isGone(test, query.workspaceRoot)),
    );
    return { ...totals, all: totals.tests.length, tests: here, gone };
  });

const notes = (gone: readonly TestTotals[], truncated: boolean): string[] => [
  ...(gone.length > 0 ? [`${gone.length} more are left out: their files are not in this checkout.`] : []),
  ...(truncated ? ['The service cut the answer off, so some tests are missing.'] : []),
];

const status = (query: Query) =>
  Effect.gen(function* () {
    const [runs, totals] = yield* Effect.all([listRuns(query, RUNS), readTests(query)], { concurrency: 2 });
    const failing = failingOf(totals);
    const flaky = flakyOf(totals);
    return {
      data: { runs, tests: totals.tests.length, failing: failing.length, flaky: flaky.length },
      lines:
        totals.all === 0
          ? yield* explainNoResults(query)
          : [
              `${totals.tests.length} tests (${scopeOf(query)}): ${failing.length} failing now, ${flaky.length} flaky.`,
              ...notes([], totals.truncated),
              '',
              'Latest runs:',
              ...renderRuns(runs),
            ],
    };
  });

const runs = (query: Query) =>
  Effect.gen(function* () {
    const found: readonly RunSummary[] = yield* listRuns(query, query.limit);
    return { data: found, lines: found.length > 0 ? renderRuns(found) : yield* explainNoResults(query) };
  });

const failing = (query: Query) =>
  Effect.gen(function* () {
    const totals = yield* readTests(query);
    const all = failingOf(totals);
    const failures = yield* readFailures(query.client, all.slice(0, query.limit), query);
    return {
      data: { total: all.length, failures },
      lines:
        totals.all === 0
          ? yield* explainNoResults(query)
          : [
              `${all.length} tests fail (${scopeOf(query)})${all.length > failures.length ? `; the first ${failures.length}, --limit for more` : ''}.`,
              ...notes(failingOf({ ...totals, tests: totals.gone }), totals.truncated),
              ...failures.map((failure, index) => `\n${renderFailure(failure, index)}`),
            ],
    };
  });

const flaky = (query: Query) =>
  Effect.gen(function* () {
    const totals = yield* readTests(query);
    const all = flakyOf(totals);
    const shown = all.slice(0, query.limit);
    return {
      data: { total: all.length, tests: shown },
      lines:
        totals.all === 0
          ? yield* explainNoResults(query)
          : [
              `${all.length} tests are flaky (${scopeOf(query)})${all.length > shown.length ? `; the first ${shown.length}, --limit for more` : ''}.`,
              ...notes([], totals.truncated),
              ...shown.map((test, index) => `\n${renderFlaky(test, index)}`),
            ],
    };
  });

const testDetail = (query: Query) =>
  Effect.gen(function* () {
    if (query.words.length === 0) {
      return yield* Effect.fail(
        new CommandError({ message: 'Name a test: its id, or words of its name, file or flow.' }),
      );
    }
    const { tests, gone, all } = yield* readTests(query);
    const found = [...tests, ...gone];
    const [only] = found.filter(({ testId }) => testId === query.words[0]).concat(found.length === 1 ? found : []);
    if (!only) {
      return {
        data: { matches: found },
        lines:
          all === 0
            ? yield* explainNoResults(query)
            : [`${found.length} tests match (${scopeOf(query)}).`, ...found.slice(0, 50).map(renderTotals)],
      };
    }
    const history = yield* query.client.getHistory({
      testId: only.testId,
      ...(query.branch ? { branch: query.branch } : {}),
      limit: 50,
    });
    const beginning = history ? yield* readBeginning(query.client, history) : undefined;
    const last = history?.entries.find(({ cell }) => cell.status === 'failed' || cell.status === 'flaky');
    const results = last ? yield* readResults(query.client, last.run.run.id, only.testId) : [];
    return {
      data: { test: only, history, beginning, results },
      lines: [
        ...(history ? renderHistory(history) : []),
        ...(only.file ? ['', `file: ${only.file}`] : []),
        ...(only.last.status === 'failed' && beginning ? ['', 'Cause:', ...renderSuspects(beginning.suspects)] : []),
        ...(last ? ['', `Last failure, in ${last.run.run.url ?? last.run.run.id}:`] : []),
        ...results.flatMap(renderResult),
      ],
    };
  });

const COMMANDS = { status, runs, failing, flaky, test: testDetail };

const isCommand = (command: string | undefined): command is keyof typeof COMMANDS =>
  command !== undefined && Object.hasOwn(COMMANDS, command);

const answer = (options: ReadCommandOptions) =>
  Effect.gen(function* () {
    const { command, kind, limit = DEFAULT_LIMIT, days, credentials } = options;
    const { DX_QA_URL: url, DX_QA_TOKEN: token } = credentials;
    if (!isCommand(command)) {
      return yield* Effect.fail(
        new CommandError({
          message: `Unknown command "${command ?? ''}"; expected push, ${Object.keys(COMMANDS).join(', ')}.`,
        }),
      );
    }
    if (!Number.isInteger(limit) || limit < 1 || !(days > 0)) {
      return yield* Effect.fail(
        new CommandError({ message: '--limit is a whole number from 1, and --days is more than 0.' }),
      );
    }
    if (kind !== undefined && !Schema.is(TestKind)(kind)) {
      return yield* Effect.fail(new CommandError({ message: `--kind is one of ${TestKind.literals.join(', ')}.` }));
    }
    if (!url || !token) {
      return yield* Effect.fail(
        new CommandError({
          message: `${url ? 'DX_QA_TOKEN' : 'DX_QA_URL'} is not set, in the environment or in .secrets/qa.env. The qa-results skill says how to set it.`,
        }),
      );
    }
    const query: Query = { ...options, kind, limit, client: QaService.makeClient({ url, token }) };
    const result: Answer = yield* COMMANDS[command](query);
    return result;
  });

/** Prints what a command found, and resolves to the exit code. */
export const read = async (options: ReadCommandOptions): Promise<number> => {
  const exit = await Effect.runPromiseExit(
    answer(options).pipe(
      Effect.mapError((error) => (error instanceof CommandError ? error.message : QaService.describeFailure(error))),
    ),
  );
  if (Exit.isSuccess(exit)) {
    const { data, lines } = exit.value;
    console.log(options.json ? JSON.stringify(data, null, 2) : lines.join('\n'));
    return 0;
  }
  console.error(`qa: ${Cause.hasDies(exit.cause) ? Cause.pretty(exit.cause) : Cause.squash(exit.cause)}`);
  return 1;
};
