//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter } from '@dxos/echo';
import { Message } from '@dxos/types';

import { InboxOperation, Mailbox } from '#types';

const handler: Operation.WithHandler<typeof InboxOperation.AddSummary> = InboxOperation.AddSummary.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ mailbox: mailboxRef, message, text, replace }) {
      const mailbox = yield* Database.load(mailboxRef);
      const { db } = yield* Database.Service;
      if (!replace && mailbox.annotations) {
        const annotations = yield* Database.load(mailbox.annotations);
        const existing = yield* Feed.query(annotations, Filter.type(Message.Message)).run;
        if (Mailbox.summaryIndex(existing).has(message)) {
          return { added: false };
        }
      }

      const annotations = Mailbox.findOrCreateAnnotations(mailbox, db);
      yield* Feed.append(annotations, [Mailbox.makeSummary({ message: { id: message }, text: text.trim() })]);
      return { added: true };
    }),
  ),
);

export default handler;
