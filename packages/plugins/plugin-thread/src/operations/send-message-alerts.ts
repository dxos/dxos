//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, Ref } from '@dxos/echo';
import { log } from '@dxos/log';
import { contentCaptureAllowed } from '@dxos/observability/AiObservability';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';
import { SpaceMember_Role } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { Message } from '@dxos/types';
import { findMentions, replaceObjectLinks } from '@dxos/ui-editor/mentions';

import { ThreadOperation } from '#types';

import { getAuthorName } from '../util.ts';

const EXCERPT_LENGTH = 280;

const MENTION_TITLE = 'You were mentioned';
const REPLY_TITLE = 'You got a reply';

const handler: Operation.WithHandler<typeof ThreadOperation.SendMessageAlerts> = ThreadOperation.SendMessageAlerts.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject: subjectRef, text, repliedTo }) {
      const [sender] = yield* Capability.getAll(AppCapabilities.InboxSender);
      if (!sender) {
        return;
      }

      const client = yield* Capability.get(ClientCapabilities.Client);
      const identity = client.halo.identity.get();
      const subject = yield* Database.load(subjectRef);
      const spaceId = Obj.getDatabase(subject)?.spaceId;
      const space = spaceId ? client.spaces.get(spaceId) : undefined;
      if (!identity || !space) {
        return;
      }

      const members = space.members.get().flatMap(({ role, identity: member }) => {
        const name = getAuthorName({
          displayName: member?.profile?.displayName,
          identityKey: toPublicKey(member?.identityKey)?.toHex(),
        });
        return role !== SpaceMember_Role.REMOVED && member?.did ? [{ did: member.did, name }] : [];
      });
      // An object's name may hold an `@name` that mentions nobody.
      const mentioned = new Set(
        findMentions(
          replaceObjectLinks(text, () => ' '),
          members.flatMap(({ name }) => (name ? [name] : [])),
        ),
      );
      const recipients = members.filter(
        ({ did, name }) => did !== identity.did && (did === repliedTo || (!!name && mentioned.has(name))),
      );
      if (recipients.length === 0) {
        return;
      }

      const edgeCanRead = contentCaptureAllowed(space.id);
      const label = edgeCanRead ? Obj.getLabel(subject) : undefined;
      // By code point, so the cut never splits a surrogate pair.
      const excerpt = Array.from(replaceObjectLinks(text)).slice(0, EXCERPT_LENGTH).join('');
      const makeAlert = (title: string) =>
        Message.make({
          sender: { identityDid: identity.did, name: identity.profile?.displayName },
          blocks: edgeCanRead ? [{ _tag: 'text', text: excerpt }] : [],
          attachments: [{ ref: Ref.make(subject), name: label }],
          properties: { subject: label ? `${title} in ${label}` : title },
        });

      yield* Effect.forEach(
        recipients,
        ({ did }) =>
          sender
            .send(did, makeAlert(did === repliedTo ? REPLY_TITLE : MENTION_TITLE))
            .pipe(
              Effect.catch((error) =>
                Effect.sync(() => log.warn('message alert not sent', { recipientDid: did, error })),
              ),
            ),
        { discard: true },
      );
    }),
  ),
);

export default handler;
