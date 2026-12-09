//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter } from '@dxos/echo';
import { Message } from '@dxos/types';

import { InboxOperation, Mailbox } from '#types';

import { withMailboxLock } from './mailbox-lock.ts';

const handler: Operation.WithHandler<typeof InboxOperation.AddSummary> = InboxOperation.AddSummary.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ mailbox: mailboxRef, message, text, replace }) {
      const mailbox = yield* Database.load(mailboxRef);
      const { db } = yield* Database.Service;
      // The check and the append run under the mailbox lock, so two runs cannot both find no summary and both add one.
      return yield* withMailboxLock(
        mailbox,
        Effect.gen(function* () {
          // Loaded even when replacing: a feed that is not in memory would otherwise be replaced by a new, empty one.
          const existing = mailbox.annotations
            ? yield* Feed.query(yield* Database.load(mailbox.annotations), Filter.type(Message.Message)).run
            : [];
          const previous = existing.filter(
            (annotation) => annotation.parentMessage === message && Mailbox.getSummaryText(annotation) !== undefined,
          );
          if (!replace && previous.length > 0) {
            return { added: false };
          }

          // The newest summary is the one shown, so a replacement is dated after the ones it replaces even if the
          // clock has gone back.
          const created = Math.max(Date.now(), ...previous.map((annotation) => Date.parse(annotation.created) + 1));
          const annotations = Mailbox.findOrCreateAnnotations(mailbox, db);
          yield* Feed.append(annotations, [
            Mailbox.makeSummary({
              message: { id: message },
              text: text.trim(),
              created: new Date(created).toISOString(),
            }),
          ]);
          return { added: true };
        }),
      );
    }),
  ),
);

export default handler;
