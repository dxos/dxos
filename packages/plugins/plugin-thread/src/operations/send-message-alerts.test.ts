//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';
import { describe, onTestFinished, test } from 'vitest';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Client } from '@dxos/client';
import { TestBuilder, performInvitation } from '@dxos/client/testing';
import { DXN, Feed, Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Harness from '@dxos/plugin-testing/Harness';
import { ProfileDocumentSchema } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { Channel, Message } from '@dxos/types';

import * as ThreadPlugin from '#meta';
import { ThreadOperation } from '#types';

const TYPES = [Channel.Channel, Feed.Feed, Message.Message];

type Sent = { recipientDid: string; message: Message.Message };

/** Alice's app, in a space she shares with Bob. */
const setup = async ({ guestName = 'Bob' }: { guestName?: string } = {}) => {
  const testBuilder = new TestBuilder();
  onTestFinished(() => testBuilder.destroy());
  const [alice, bob] = await Promise.all(
    ['Alice', guestName].map(async (displayName) => {
      const client = new Client({ services: testBuilder.createLocalClientServices(), types: TYPES });
      await client.initialize();
      onTestFinished(() => client.destroy());
      await client.halo.createIdentity(create(ProfileDocumentSchema, { displayName }));
      return client;
    }),
  );
  const space = await alice.spaces.create();
  await space.waitUntilReady();
  await Promise.all(performInvitation({ host: space, guest: bob.spaces }));
  const bobDid = bob.halo.identity.get()?.did;
  invariant(bobDid);

  const sent: Sent[] = [];
  const host = Plugin.define(Plugin.makeMeta({ key: DXN.make('com.example.plugin.host'), name: 'Host' })).pipe(
    Plugin.addModule({
      id: 'host',
      provides: [AppCapabilities.InboxSender, ClientCapabilities.Client],
      activatesOn: ActivationEvents.Startup,
      activate: () =>
        Effect.succeed([
          Capability.contribute(AppCapabilities.InboxSender, {
            send: (recipientDid, message) => Effect.sync(() => void sent.push({ recipientDid, message })),
          }),
          Capability.contribute(ClientCapabilities.Client, alice),
        ]),
    }),
    Plugin.make,
  );
  const harness = await Harness.createComposerTestApp({ plugins: [host(), ThreadPlugin.make()] });
  onTestFinished(() => harness[Symbol.asyncDispose]());

  const channel = space.db.add(Channel.make({ name: 'engineering' }));
  const aliceDid = alice.halo.identity.get()?.did;
  const notify = (text: string, repliedTo?: string) =>
    harness.invoke(ThreadOperation.SendMessageAlerts, { subject: Ref.make(channel), text, repliedTo });
  return { channel, notify, sent, aliceDid, bobDid };
};

describe('ThreadOperation.SendMessageAlerts', () => {
  test('alerts the people a message mentions, but not its author', async ({ expect }) => {
    const { channel, notify, sent, bobDid } = await setup();
    await notify('@Bob and @Alice, see [Uploads](echo:///01J00000000000000000000000)');

    expect(sent.map(({ recipientDid }) => recipientDid)).toEqual([bobDid]);
    const [{ message }] = sent;
    expect(message.properties?.subject).toBe('You were mentioned in engineering');
    expect(Message.extractText(message)).toBe('@Bob and @Alice, see Uploads');
    expect(message.attachments?.map(({ ref }) => ref.uri)).toEqual([Ref.make(channel).uri]);
  });

  test('alerts nobody for a name inside a link, or one no member has', async ({ expect }) => {
    const { notify, sent } = await setup();
    await notify('Notes: [Call with @Bob](echo:///01J00000000000000000000000), cc @Carol');
    expect(sent).toEqual([]);
  });

  test('alerts the author replied to, once even if mentioned as well', async ({ expect }) => {
    const { notify, sent, bobDid } = await setup();
    await notify('On it');
    expect(sent).toEqual([]);

    await notify('On it', bobDid);
    await notify('On it, @Bob', bobDid);
    expect(sent.map(({ recipientDid }) => recipientDid)).toEqual([bobDid, bobDid]);
    expect(sent.map(({ message }) => message.properties?.subject)).toEqual([
      'You got a reply in engineering',
      'You got a reply in engineering',
    ]);
  });

  test('alerts the author replied to who has no display name', async ({ expect }) => {
    const { notify, sent, bobDid } = await setup({ guestName: '' });
    await notify('On it', bobDid);
    expect(sent.map(({ recipientDid }) => recipientDid)).toEqual([bobDid]);
  });

  test('alerts nobody for a reply to oneself, or to someone outside the space', async ({ expect }) => {
    const { notify, sent, aliceDid } = await setup();
    await notify('Also this', aliceDid);
    await notify('Hello', 'did:halo:stranger');
    expect(sent).toEqual([]);
  });
});
