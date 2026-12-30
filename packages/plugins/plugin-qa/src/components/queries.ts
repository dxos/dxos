//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import * as Stream from 'effect/Stream';

import { type Demo, type Head, type QaService } from '@dxos/qa';

import { type Design, type Selection } from '#model';

import { readHistory } from './Commits/queries.ts';

/** CI pushes a run every few minutes, and a read of the matrix is megabytes. */
const STALE = '2 minutes';

/** How long an answer outlives the last view of it, so that going away and back reads nothing. */
const KEPT = '30 minutes';

/** The links in a run or a demo are signed for an hour, so it must be read again within that. */
const LINKS_KEPT = '15 minutes';

/** The branch that every other one is merged into. */
const MAIN = 'main';

/** About as many runs of main as the service reads before it leaves rows out. */
const MAIN_RUNS = 60;

const fresh = Atom.swr({ staleTime: STALE });

/** As many demos as fill a tall screen of cards; older ones are read when asked for. */
export const DEMOS_PAGE = 48;

export type DemoPage = { demos: readonly Demo[]; hasOlder: boolean };

const readDemos = (client: QaService.Reader) =>
  Stream.paginate(undefined, (before: string | undefined) =>
    client.listDemos({ limit: DEMOS_PAGE, ...(before === undefined ? {} : { before }) }).pipe(
      Effect.map(({ demos }): readonly [readonly DemoPage[], Option.Option<string | undefined>] => {
        // A page is longer than asked for where demos started together, and never shorter while there are more.
        const last = demos.length < DEMOS_PAGE ? undefined : demos.at(-1);
        return [
          [{ demos, hasOlder: last !== undefined }],
          Option.map(Option.fromUndefinedOr(last), ({ run }) => run.run.startedAt),
        ];
      }),
    ),
  );

const makeQueries = (client: QaService.Reader) => {
  /** The newest runs of the main branch, asked for apart, since the others push them out of the newest of all. */
  const mainMatrix = Atom.make(client.getMatrix({ branch: MAIN, runs: MAIN_RUNS })).pipe(Atom.setIdleTTL(KEPT), fresh);
  const mainReadAt = Atom.map(mainMatrix, (result) =>
    AsyncResult.isSuccess(result) ? result.value.readAt : undefined,
  );
  return {
    /** The newest runs of every branch. */
    matrix: Atom.make(client.getMatrix({})).pipe(Atom.setIdleTTL(KEPT), fresh),
    mainMatrix,
    /** How every test of main last went; read with each new answer of the matrix, so that both are of one time. */
    current: Atom.make((get) =>
      get(mainReadAt) === undefined ? Effect.never : client.getCurrentCounts({ branch: MAIN }),
    ).pipe(Atom.setIdleTTL(KEPT)),
    history: Atom.family((testId: string) =>
      Atom.make(client.getHistory({ testId })).pipe(Atom.setIdleTTL(KEPT), fresh),
    ),
    run: Atom.family((runId: string) => Atom.make(client.getRun({ runId })).pipe(Atom.setIdleTTL(LINKS_KEPT), fresh)),
    /** Page after page, newest first; writing to it reads the next. */
    demos: Atom.pull(readDemos(client)).pipe(Atom.setIdleTTL(LINKS_KEPT), fresh),
    /** By the heads as JSON, so that two views of the same runs share one read. */
    commits: Atom.family((heads: string) => {
      const parsed: readonly Head[] = JSON.parse(heads);
      return Atom.make(readHistory(client, parsed)).pipe(Atom.setIdleTTL(KEPT), fresh);
    }),
    /** What is open beside a dashboard, by the dashboard, for when the reader comes back to it. */
    selection: Atom.family((_design: Design) => Atom.make<Selection | undefined>(undefined).pipe(Atom.keepAlive)),
    /** The rows of a dashboard that the reader opened (true) or closed (false). */
    toggled: Atom.family((_design: Design) => Atom.make<ReadonlyMap<string, boolean>>(new Map()).pipe(Atom.keepAlive)),
    /** The run chosen on the overview. */
    chosenRun: Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive),
    /** The demo that is open. */
    chosenDemo: Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive),
    /** The node chosen in a dashboard's sidebar, kept so that another dashboard can open it at one. */
    chosen: Atom.family((_design: Design) => Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive)),
  };
};

export type Queries = ReturnType<typeof makeQueries>;

const byClient = new WeakMap<QaService.Reader, Queries>();

/**
 * Every read the dashboards make of the service, as atoms that keep their answer after the view is gone: it is shown
 * at once when a view comes back, and read again behind it once stale.
 */
export const queriesOf = (client: QaService.Reader): Queries => {
  const queries = byClient.get(client) ?? makeQueries(client);
  byClient.set(client, queries);
  return queries;
};
