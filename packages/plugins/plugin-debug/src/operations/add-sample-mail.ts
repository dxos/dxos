//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter } from '@dxos/echo';
import * as SystemTags from '@dxos/plugin-inbox/SystemTags';
import { Message } from '@dxos/types';

import { DebugOperation } from '#types';

import { MAIL_DATASETS, earliestNowAfter, generateMail } from '../samples/mail-datasets.ts';

const handler: Operation.WithHandler<typeof DebugOperation.AddSampleMail> = DebugOperation.AddSampleMail.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ mailbox: mailboxRef, dataset, count }) {
      const mailbox = yield* Database.load(mailboxRef);
      const feed = yield* Database.load(mailbox.feed);
      const index = yield* Database.load(mailbox.tags);
      // A feed that already holds mail may have been processed up to its newest message, so new mail is dated after it.
      const existing = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      const newest = existing.reduce<number | undefined>((latest, message) => {
        const created = Date.parse(message.created);
        return latest === undefined || created > latest ? created : latest;
      }, undefined);
      // Mail from the last few milliseconds leaves no room to date the new messages apart before now, so wait it out.
      const gap = newest === undefined ? 0 : earliestNowAfter(newest, count) - Date.now();
      if (gap > 0) {
        yield* Effect.sleep(Duration.millis(gap));
      }
      // A timer can fire a millisecond before `Date.now()` reaches its target, so the wait alone does not guarantee it.
      const now = newest === undefined ? Date.now() : Math.max(Date.now(), earliestNowAfter(newest, count));
      const messages = generateMail({ seeds: MAIL_DATASETS[dataset](), count, now, after: newest });

      // The sample spaces' own seeding path: inbox membership in the mailbox's tag index, then one feed append, so a
      // pipeline watching the feed sees each message as a new item.
      yield* SampleSpace.tagBatch(
        messages.map((message) => ({ object: message, key: 'inbox' })),
        { index, resolve: (db) => SystemTags.findOrCreateSystemTag(db, 'inbox') },
      ).pipe(Effect.provideService(SampleSpace.Tags, SampleSpace.makeTags()));
      yield* Database.appendToFeed(feed, messages);

      return { ids: messages.map((message) => message.id) };
    }),
  ),
);

export default handler;
