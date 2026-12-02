//
// Copyright 2026 DXOS.org
//

/**
 * Reads bank transaction notifications from a real Gmail account and exports the transactions they report as a
 * statement CSV (`date,type,symbol,quantity,price,amount,currency,description,account`), or with `--echo` records them
 * in a local ECHO space. Nothing is synced: the script searches Gmail and reads the matches in memory.
 *
 * Usage (from packages/stories/stories-finance): `moon run stories-finance:bank-import -- --help`.
 * Credentials and output are described in README.md beside this file.
 */

import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';
import * as Schedule from 'effect/Schedule';
import type * as Scope from 'effect/Scope';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { Client } from '@dxos/client';
import { credentialsLayerConfig } from '@dxos/compute-runtime';
import { Config as ClientConfig } from '@dxos/config';
import { Database, Feed, Filter } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Gmail from '@dxos/plugin-google/Gmail';

import { findSecretsDir, readGoogleOAuth, resolveAccessToken } from './credentials.ts';
import { toCsv, toCsvRows, toTable } from './export.ts';
import {
  type Stage,
  type Summary,
  importBankNotifications,
  parsedMessages,
  scanBankNotifications,
} from './pipeline.ts';

class SpaceNotLoaded extends BaseError.extend('SpaceNotLoaded', 'Space did not load') {}
class UsageError extends BaseError.extend('UsageError', 'Invalid arguments; run with --help') {}

const USAGE = `Usage: moon run stories-finance:bank-import -- [options]

  --query <search>   Gmail search (default: mail from PKO BP, mBank, Revolut and ING)
  --since <when>     only mail since a date (2026-11-01) or a period (30d, 6m, 1y); default 30d
  --max <n>          most messages to read (default 200)
  --out <file>       CSV to write (default ~/bank-transactions.csv)
  --dry-run          print the parsed transactions; write nothing
  --echo             record into a local ECHO space instead of writing a CSV
  --dir <path>       ECHO client storage for --echo (default ~/.local/share/dxos/bank-import)
  --verbose          list every message read, with how it was classified
  --help             show this text
`;

/** Real banks' senders, matched as Gmail matches words in an address; narrow it with `--query` for your banks. */
const DEFAULT_QUERY = 'from:(pkobp OR mbank OR revolut OR ing.pl OR ingbank)';

type Options = {
  readonly query: string;
  readonly max: number;
  readonly out: string;
  readonly dryRun: boolean;
  readonly echo: boolean;
  readonly dir: string;
  readonly verbose: boolean;
  readonly help: boolean;
};

/** A `--since` value as a Gmail search term. */
const sinceTerm = (since: string): string | undefined => {
  if (/^\d+[dmy]$/.test(since)) {
    return `newer_than:${since}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(since)) {
    return `after:${since.replace(/-/g, '/')}`;
  }
  return undefined;
};

const parseOptions = (argv: readonly string[]): Effect.Effect<Options, UsageError> =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            'query': { type: 'string' },
            'since': { type: 'string' },
            'max': { type: 'string', default: '200' },
            'out': { type: 'string', default: join(homedir(), 'bank-transactions.csv') },
            'dry-run': { type: 'boolean', default: false },
            'echo': { type: 'boolean', default: false },
            'dir': { type: 'string', default: join(homedir(), '.local', 'share', 'dxos', 'bank-import') },
            'verbose': { type: 'boolean', default: false },
            'help': { type: 'boolean', default: false },
          },
        }),
      catch: UsageError.wrap(),
    });
    const max = Number(values.max);
    if (!Number.isInteger(max) || max < 1) {
      return yield* Effect.fail(new UsageError({ message: `--max must be a positive integer, not ${values.max}` }));
    }
    const since = values.since ?? (values.query ? undefined : '30d');
    const term = since === undefined ? undefined : sinceTerm(since);
    if (since !== undefined && term === undefined) {
      return yield* Effect.fail(new UsageError({ message: `--since takes a date or a period such as 30d: ${since}` }));
    }
    return {
      query: [values.query ?? DEFAULT_QUERY, term].filter((part) => part !== undefined).join(' '),
      max,
      out: resolve(values.out),
      dryRun: values['dry-run'],
      echo: values.echo,
      dir: values.dir,
      verbose: values.verbose,
      help: values.help,
    };
  });

const print = (line = '') => process.stdout.write(`${line}\n`);

const TYPES = [Feed.Feed, Finance.Portfolio, Finance.Account, Finance.Transaction, Finance.Instrument];

/**
 * Opens (creating on first use) a client whose state persists under `dataRoot`, with an identity and one space whose
 * id is kept beside the client's state; closed with the scope.
 */
const openSpace = (dataRoot: string): Effect.Effect<Database.Database, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.gen(function* () {
      mkdirSync(dataRoot, { recursive: true });
      const client = new Client({
        config: new ClientConfig({ runtime: { client: { storage: { persistent: true, dataRoot } } } }),
      });
      yield* Effect.promise(() => client.initialize());
      yield* Effect.promise(() => client.addTypes(TYPES));
      if (!client.halo.identity.get()) {
        yield* Effect.promise(() => client.halo.createIdentity());
      }
      const idFile = join(dataRoot, 'space-id');
      const spaceId = existsSync(idFile) ? readFileSync(idFile, 'utf8').trim() : undefined;
      const space = spaceId
        ? yield* Effect.suspend(() => {
            const found = client.spaces.get().find((candidate) => candidate.id === spaceId);
            return found ? Effect.succeed(found) : Effect.fail(new SpaceNotLoaded({ context: { spaceId } }));
          }).pipe(Effect.retry({ schedule: Schedule.spaced('200 millis'), times: 150 }), Effect.orDie)
        : yield* Effect.promise(() => client.spaces.create());
      writeFileSync(idFile, space.id);
      yield* Effect.promise(() => space.waitUntilReady());
      return { client, db: space.db };
    }),
    ({ client }) => Effect.promise(() => client.destroy()),
  ).pipe(Effect.map(({ db }) => db));

/** The portfolio the import records into, created on the first run. */
const bankPortfolio = Effect.gen(function* () {
  const portfolios = yield* Database.query(Filter.type(Finance.Portfolio)).run;
  const existing = portfolios.find((portfolio) => portfolio.name === 'Bank');
  return existing ?? (yield* Database.add(Finance.makePortfolio({ name: 'Bank' })));
});

/** The live Gmail API, authorized by `token`. */
const gmailLayer = (token: string) =>
  Gmail.Api.Live.pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(Gmail.Credentials.default),
    Layer.provide(credentialsLayerConfig([{ service: 'com.google', apiKey: Config.succeed(Redacted.make(token)) }])),
  );

const onProgress = (stage: Stage, { scanned, matched, added }: Summary) =>
  print(`${stage}: scanned ${scanned}, matched ${matched}${stage === 'written' ? `, added ${added}` : ''}`);

const report = (summary: Summary, verbose: boolean) => {
  if (verbose) {
    print();
    for (const { category, from, subject, notification } of summary.messages) {
      print(`${notification ? 'parsed' : category.padEnd(11)}  ${from}  ${subject}`);
    }
  }
  const rows = toCsvRows(parsedMessages(summary));
  print();
  print(rows.length > 0 ? toTable(rows) : 'No transaction notifications parsed.');
  if (summary.unparsed.length > 0) {
    print();
    print(`Looked like transactions but no wording matched (${summary.unparsed.length}):`);
    for (const subject of summary.unparsed) {
      print(`  ${subject}`);
    }
  }
  return rows;
};

const program = Effect.gen(function* () {
  const options = yield* parseOptions(process.argv.slice(2));
  if (options.help) {
    print(USAGE);
    return;
  }

  const oauth = readGoogleOAuth(process.env, findSecretsDir(dirname(fileURLToPath(import.meta.url))));
  print(`credentials: ${oauth.sources.join(', ') || 'none found'}`);
  const token = yield* resolveAccessToken(oauth).pipe(Effect.provide(FetchHttpClient.layer));
  print(`query: ${options.query} (at most ${options.max} messages)`);

  if (options.echo && !options.dryRun) {
    const db = yield* openSpace(options.dir);
    const summary = yield* Effect.gen(function* () {
      const portfolio = yield* bankPortfolio;
      return yield* importBankNotifications({ query: options.query, max: options.max, portfolio, onProgress });
    }).pipe(Effect.provide(Layer.merge(Database.layer(db), gmailLayer(token))));
    report(summary, options.verbose);
    print();
    print(
      `Recorded ${summary.added} new transactions (${summary.skipped} already there) in the local space at ${options.dir}.`,
    );
    return;
  }

  const summary = yield* scanBankNotifications({ query: options.query, max: options.max, onProgress }).pipe(
    Effect.provide(gmailLayer(token)),
  );
  const rows = report(summary, options.verbose);
  print();
  if (options.dryRun) {
    print(`Dry run: ${rows.length} transactions, nothing written.`);
    return;
  }
  // The file holds personal financial data, so only its owner may read it.
  writeFileSync(options.out, toCsv(rows), { mode: 0o600 });
  print(`Wrote ${rows.length} transactions to ${options.out}`);
}).pipe(
  Effect.scoped,
  Effect.tapError((error) =>
    Effect.sync(() => {
      const text = String(error);
      if (/\b40[13]\b|unauthori[sz]ed|insufficient/i.test(text)) {
        print('Gmail refused the token: it must be fresh (an hour at most) and carry the gmail.readonly scope.');
      }
    }),
  ),
);

void EffectEx.runAndForwardErrors(program);
