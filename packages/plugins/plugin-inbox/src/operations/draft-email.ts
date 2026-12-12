//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { DraftMessage } from '@dxos/types';

import { InboxOperation, SystemTags } from '#types';

import { createDraftMessage } from '../util/index.ts';

const handler: Operation.WithHandler<typeof InboxOperation.DraftEmail> = InboxOperation.DraftEmail.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ subject, to, body, replyTo, mailbox: mailboxRef }) {
      const replyToMessage = !replyTo ? undefined : yield* Database.load(replyTo);
      const mailbox = yield* Database.load(mailboxRef);

      // The same props the composer builds, so a reply joins its thread (`threadId`, `parentMessage`)
      // and carries the threading headers send needs.
      const props = createDraftMessage({
        mode: replyToMessage ? 'reply' : 'compose',
        message: replyToMessage,
        subject,
        body,
        mailbox,
      });
      const message = yield* Database.add(
        DraftMessage.make({
          ...props,
          properties: {
            ...props.properties,
            to: to || props.properties?.to,
            subject: subject || props.properties?.subject,
          },
        }),
      );

      // Tag as 'draft' so the Drafts view picks it up — same mechanism every draft-creation path uses.
      yield* SystemTags.toggleTag(mailbox, message, 'draft');

      return {
        newMessageDXN: Obj.getURI(message),
      };
    }),
  ),
);

export default handler;
