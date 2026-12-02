//
// Copyright 2026 DXOS.org
//

/**
 * Imports bank transaction notifications from a real Gmail account into a local ECHO space.
 *
 * Nothing is synced: the script searches Gmail, reads the matching messages in memory, and writes only the parsed
 * transactions, under a portfolio named "Bank", to a persistent local client (nothing replicates to EDGE).
 *
 * Usage (from packages/stories/stories-finance):
 *   GOOGLE_ACCESS_TOKEN=<OAuth access token with gmail.readonly> moon run stories-finance:bank-import
 *
 * Environment:
 *   GOOGLE_ACCESS_TOKEN  required; e.g. from the OAuth playground with the `gmail.readonly` scope (valid for an hour).
 *   BANK_IMPORT_QUERY    Gmail search; defaults to the fictional banks' senders over the last 30 days.
 *   BANK_IMPORT_MAX      most messages to read (default 200).
 *   BANK_IMPORT_DIR      client storage (default ~/.local/share/dxos/bank-import).
 */

import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Schedule from 'effect/Schedule';
import type * as Scope from 'effect/Scope';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@dxos/client';
import { credentialsLayerConfig } from '@dxos/compute-runtime';
import { Config as ClientConfig } from '@dxos/config';
import { Database, Feed, Filter } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Gmail from '@dxos/plugin-google/Gmail';

import { BANK_QUERY } from './fixtures.ts';
import { importBankNotifications } from './pipeline.ts';

class SpaceNotLoaded extends BaseError.extend('SpaceNotLoaded', 'Space did not load') {}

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

/** The live Gmail API, authorized by the access token in `GOOGLE_ACCESS_TOKEN`. */
const GmailLive = Gmail.Api.Live.pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(Gmail.Credentials.default),
  Layer.provide(credentialsLayerConfig([{ service: 'com.google', apiKey: Config.Redacted('GOOGLE_ACCESS_TOKEN') }])),
);

const program = Effect.gen(function* () {
  const env = process.env;
  const db = yield* openSpace(env.BANK_IMPORT_DIR ?? join(homedir(), '.local', 'share', 'dxos', 'bank-import'));
  const summary = yield* Effect.gen(function* () {
    const portfolio = yield* bankPortfolio;
    return yield* importBankNotifications({
      query: env.BANK_IMPORT_QUERY ?? BANK_QUERY,
      max: Number(env.BANK_IMPORT_MAX ?? 200),
      portfolio,
      onProgress: (stage, { scanned, matched, added }) =>
        process.stdout.write(`${stage}: scanned ${scanned}, matched ${matched}, added ${added}\n`),
    });
  }).pipe(Effect.provide(Layer.merge(Database.layer(db), GmailLive)));
  process.stdout.write(
    `${JSON.stringify({ ...summary, messages: summary.messages.map(({ subject, category }) => ({ subject, category })) }, null, 2)}\n`,
  );
}).pipe(Effect.scoped);

void EffectEx.runAndForwardErrors(program);
