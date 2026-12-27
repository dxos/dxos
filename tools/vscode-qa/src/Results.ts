//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import * as EffectEx from '@dxos/effect/EffectEx';
import { QaService, TestTotalsList } from '@dxos/qa';

import { type Credentials } from './credentials.ts';
import { type TotalsIndex, indexTotals } from './summary.ts';

const DAY = 24 * 60 * 60_000;
const READ_TIMEOUT = 60_000;

/** After a failure, so that a service that is down is not asked at every change of focus. */
const RETRY_AFTER = 5 * 60_000;

/** What the results are of: another value is another question. */
export type Scope = { url: string; days: number; branch: string };

export type Loaded = { totals: TestTotalsList; index: TotalsIndex };

export type Status =
  | { type: 'no-token' }
  | { type: 'reading' }
  | { type: 'ready' }
  /** In words for a person, and never with the token. */
  | { type: 'failed'; message: string };

export type ReadOptions = { credentials: Credentials | undefined; days: number; branch: string };

export type ResultsOptions = {
  /** Where answers are kept between windows. */
  directory: string;
  makeClient?: (credentials: Credentials) => Pick<QaService.Reader, 'getTestTotals'>;
  onChange: () => void;
  now?: () => number;
};

const Cache = Schema.fromJsonString(TestTotalsList);

/** The totals of every test in one answer, kept in memory and on disk, and read again when they are old. */
export class Results {
  readonly #options: ResultsOptions;
  readonly #now: () => number;
  #scope: string | undefined;
  #loaded: Loaded | undefined;
  #status: Status = { type: 'reading' };
  #failedAt = 0;
  #reading: Promise<void> | undefined;

  constructor(options: ResultsOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  get loaded(): Loaded | undefined {
    return this.#loaded;
  }

  get status(): Status {
    return this.#status;
  }

  /** Reads the results when those there are older than `maxAge`; one read runs at a time, and it never fails. */
  async refresh(options: ReadOptions, maxAge: number): Promise<void> {
    // A read for another address or period cannot stand in for this one.
    while (this.#reading) {
      await this.#reading;
    }
    this.#reading = this.#refresh(options, maxAge).finally(() => {
      this.#reading = undefined;
    });
    await this.#reading;
  }

  async #refresh({ credentials, days, branch }: ReadOptions, maxAge: number): Promise<void> {
    if (!credentials) {
      this.#scope = undefined;
      this.#loaded = undefined;
      this.#setStatus({ type: 'no-token' });
      return;
    }
    const scope = JSON.stringify([credentials.url, days, branch]);
    if (scope !== this.#scope) {
      this.#scope = scope;
      this.#loaded = undefined;
      this.#failedAt = 0;
    }
    const isFresh = () => this.#loaded !== undefined && this.#now() - Date.parse(this.#loaded.totals.readAt) < maxAge;
    const file = path.join(
      this.#options.directory,
      `totals-${createHash('sha256').update(scope).digest('hex').slice(0, 16)}.json`,
    );
    if (!isFresh()) {
      // Another window may have read it since.
      await this.#load(file);
    }
    if (isFresh()) {
      this.#setStatus({ type: 'ready' });
      return;
    }
    if (maxAge > 0 && this.#now() - this.#failedAt < RETRY_AFTER) {
      return;
    }
    this.#setStatus({ type: 'reading' });
    const { makeClient = QaService.makeClient } = this.#options;
    const outcome = await EffectEx.runPromise(
      Effect.suspend(() =>
        makeClient(credentials).getTestTotals({
          since: new Date(this.#now() - days * DAY).toISOString(),
          ...(branch ? { branch } : {}),
        }),
      ).pipe(
        Effect.mapError(QaService.describeFailure),
        Effect.timeoutOrElse({
          duration: READ_TIMEOUT,
          orElse: () => Effect.fail('The QA service did not answer in time.'),
        }),
        // An address that is no address throws where the request is made.
        Effect.catchDefect(() => Effect.fail('The QA service could not be asked; check its address.')),
        Effect.result,
      ),
    );
    if (outcome._tag === 'Failure') {
      this.#failedAt = this.#now();
      this.#setStatus({ type: 'failed', message: outcome.failure });
      return;
    }
    this.#set(outcome.success);
    this.#setStatus({ type: 'ready' });
    await this.#save(file, outcome.success);
  }

  async #load(file: string): Promise<void> {
    const text = await readFile(file, 'utf8').catch(() => undefined);
    const cached = text === undefined ? undefined : Schema.decodeUnknownResult(Cache)(text);
    if (cached?._tag === 'Success' && cached.success.readAt > (this.#loaded?.totals.readAt ?? '')) {
      this.#set(cached.success);
      this.#options.onChange();
    }
  }

  async #save(file: string, totals: TestTotalsList): Promise<void> {
    // Renamed into place, so that another window never reads half of it. A cache that cannot be written is only slower.
    const part = `${file}.${process.pid}`;
    await mkdir(path.dirname(file), { recursive: true })
      .then(() => writeFile(part, JSON.stringify(totals)))
      .then(() => rename(part, file))
      .catch(() => undefined);
  }

  #set(totals: TestTotalsList): void {
    this.#loaded = { totals, index: indexTotals(totals.tests) };
  }

  #setStatus(status: Status): void {
    this.#status = status;
    this.#options.onChange();
  }
}
