//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schedule from 'effect/Schedule';
import type * as Scope from 'effect/Scope';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Client } from '@dxos/client';
import { Config } from '@dxos/config';
import { Database, Feed, Filter } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import * as Subscription from '@dxos/plugin-magazine/Subscription';

import { Finance } from '#types';

class SpaceNotLoaded extends BaseError.extend('SpaceNotLoaded', 'Space did not load') {}

/** A local, persistent client and the space the finance feeds live in. */
export type FinanceSpace = {
  readonly client: Client;
  readonly db: Database.Database;
};

const TYPES = [Feed.Feed, Finance.Observation, Subscription.Post];

/**
 * Opens (creating on first use) a client whose state persists under `dataRoot`, with an identity and its default
 * space; closed with the scope. Local only: nothing replicates to EDGE.
 */
export const open = (dataRoot: string): Effect.Effect<FinanceSpace, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.gen(function* () {
      mkdirSync(dataRoot, { recursive: true });
      const client = new Client({
        config: new Config({ runtime: { client: { storage: { persistent: true, dataRoot } } } }),
      });
      yield* Effect.promise(() => client.initialize());
      yield* Effect.promise(() => client.addTypes(TYPES));
      if (!client.halo.identity.get()) {
        yield* Effect.promise(() => client.halo.createIdentity());
      }
      // The space's id is kept beside the client's state, since a client has no notion of "the" space to reopen.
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
  );

/** The feed a source writes to, created on first use. */
export const feedFor = (source: string): Effect.Effect<Feed.Feed, never, Database.Service> =>
  Effect.gen(function* () {
    const kind = Finance.feedKind(source);
    const feeds = yield* Database.query(Filter.type(Feed.Feed)).run;
    const existing = feeds.find((feed) => feed.kind === kind);
    if (existing) {
      return existing;
    }
    return yield* Database.add(Feed.make({ name: source, kind }));
  });
