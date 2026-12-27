//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Feed, Obj } from '@dxos/echo';
import { Fact } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Profile } from '@dxos/pipeline-conversation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Channel, Message, Organization, Person } from '@dxos/types';
import { type NamedObject } from '@dxos/ui-editor';

import * as BrainPlugin from '#meta';

import { subscribeNamedObjects } from '../named-objects.ts';

await Harness.preload({ plugins: [ClientPlugin.make({}), BrainPlugin.make()] });

describe('subscribeNamedObjects', () => {
  test('follows the names of the contacts and the deletion of messages', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [ClientPlugin.make({}), BrainPlugin.make()] });
    const client = harness.get(ClientCapabilities.Client);
    await client.waitUntilInitialized();
    await client.addTypes([Channel.Channel, Feed.Feed, Message.Message, Organization.Organization, Person.Person]);
    await client.halo.createIdentity();
    const space = await client.spaces.create();
    await space.waitUntilReady();

    const okapi = space.db.add(Organization.make({ name: 'Okapi' }));
    const feed = Feed.make();
    const channel = space.db.add(
      Channel.make({ name: 'general', backend: { kind: Channel.FeedBackendKind, config: feed } }),
    );
    const message = Message.make({ sender: { name: 'Mei' }, blocks: [{ _tag: 'text', text: 'Okapi is hiring.' }] });
    await space.db.appendToFeed(feed, [message]);
    await space.db.flush();

    await EffectEx.runPromise(
      client.memory(space.id).put([
        Fact.make({
          id: 'f1',
          assertion: {
            subject: { kind: 'entity', entity: Obj.getURI(okapi) },
            predicate: 'is',
            object: { kind: 'literal', literal: 'hiring' },
          },
          factuality: { value: 'CT+', polarity: '+' },
          attribution: {
            source: Profile.uriOf(channel, message.id),
            conversation: Profile.uriOf(channel),
            generatedAtTime: new Date().toISOString(),
          },
          recordedAt: new Date().toISOString(),
          extractor: { id: 'test', model: 'none', version: '1' },
          sourceHash: 'f1',
        }),
      ]),
    );

    let objects: readonly NamedObject[] | undefined;
    const unsubscribe = subscribeNamedObjects(client, channel, (next) => {
      objects = next;
    });
    const uri = Obj.getURI(okapi);
    await expect.poll(() => objects).toEqual([{ uri, names: ['Okapi'] }]);

    Obj.update(okapi, (okapi) => {
      okapi.name = 'Okapi Labs';
    });
    await expect.poll(() => objects).toEqual([{ uri, names: ['Okapi Labs'] }]);

    await space.db.deleteFromFeed(feed, [message]);
    await expect.poll(() => objects).toEqual([]);
    unsubscribe();
  });
});
