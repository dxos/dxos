//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import * as SystemTags from '@dxos/plugin-inbox/SystemTags';

import { DebugOperation } from '#types';

import { MAIL_DATASETS, generateMail } from '../samples/mail-datasets.ts';

const handler: Operation.WithHandler<typeof DebugOperation.AddSampleMail> = DebugOperation.AddSampleMail.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ mailbox: mailboxRef, dataset, count }) {
      const mailbox = yield* Database.load(mailboxRef);
      const feed = yield* Database.load(mailbox.feed);
      const index = yield* Database.load(mailbox.tags);
      const messages = generateMail({ seeds: MAIL_DATASETS[dataset](), count, now: Date.now() });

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
