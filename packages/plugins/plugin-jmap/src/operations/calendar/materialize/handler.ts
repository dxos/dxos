//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as Calendar from '@dxos/plugin-inbox/Calendar';

import { JmapOperation } from '#types';

import { JMAP_DOMAIN } from '../../../constants.ts';
import { JmapCalendarTargetMissingError } from '../../../errors.ts';
import { databaseOf } from '../../database-of.ts';

/** Find-or-create the local Calendar for a remote calendar id, keyed by `{ source: JMAP_DOMAIN, id }`. */
const findOrCreateCalendar = (remoteId: string, name: string) =>
  Effect.gen(function* () {
    const existing = yield* Database.query(
      Query.select(Filter.foreignKeys(Calendar.Calendar, [{ source: JMAP_DOMAIN, id: remoteId }])),
    ).run;
    const candidate = existing.find(Calendar.instanceOf);
    if (candidate) {
      if (candidate.name !== name) {
        Obj.update(candidate, (candidate) => {
          candidate.name = name;
        });
      }
      return candidate;
    }
    return yield* Database.add(Calendar.make({ [Obj.Meta]: { keys: [{ source: JMAP_DOMAIN, id: remoteId }] }, name }));
  });

/**
 * Eagerly materializes the local Calendar for a selected remote calendar so the sync cursor's target
 * exists before the cursor is created. Idempotent per remote calendar (its name is refreshed).
 */
const handler: Operation.WithHandler<typeof JmapOperation.MaterializeJmapCalendarTarget> =
  JmapOperation.MaterializeJmapCalendarTarget.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ connection, remoteTarget }) {
        if (!remoteTarget) {
          // Calendars are multi-target: the coordinator always passes the selected calendar.
          return yield* Effect.fail(new JmapCalendarTargetMissingError());
        }
        const db = yield* databaseOf(connection);
        return yield* findOrCreateCalendar(remoteTarget.id, remoteTarget.name).pipe(
          Effect.map((calendar) => ({ target: Ref.make(calendar) })),
          Effect.provide(Database.layer(db)),
        );
      }),
    ),
  );

export default handler;
