//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Collection, Filter, Obj, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as MarkdownPlugin from '@dxos/plugin-markdown/MarkdownPlugin';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import * as SpaceEvents from '@dxos/plugin-space/SpaceEvents';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as Harness from '@dxos/plugin-testing/Harness';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';

import * as MeetingPlugin from '#meta';
import { Meeting, MeetingView } from '#types';

const plugins = () => [
  ClientPlugin.make({ types: [Collection.Collection] }),
  SpacePlugin.make({}),
  CallsPlugin.make(),
  TranscriptionPlugin.make(),
  MarkdownPlugin.make(),
  MeetingPlugin.make(),
];

await Harness.preload({ plugins: plugins() });

describe('create Meeting entry', () => {
  test('a new meeting is stored once, with its documents, and opens on its call', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: plugins() });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    await harness.waitForEvent(ClientEvents.SpacesAvailable);

    // The dialog fires this when it opens; the entry is contributed only then.
    await harness.fire(SpaceEvents.CreateObjectRequested);
    const entry = harness
      .getAll(SpaceCapabilities.CreateObjectEntry)
      .find(({ id }) => id === Type.getTypename(Meeting.Meeting));
    if (!entry) {
      throw new Error('plugin-meeting contributes no create entry for Meeting');
    }

    const { object } = await harness.runPromise(entry.createObject({ name: 'Design review' }, { db: defaultSpace.db }));

    const stored = await defaultSpace.db.query(Filter.type(Meeting.Meeting)).run();
    expect(stored.map(({ name }) => name)).toEqual(['Design review']);
    expect(object).toBe(stored[0]);
    const [meeting] = stored;
    for (const ref of [meeting.transcript, meeting.notes, meeting.summary]) {
      expect(await ref.load()).toBeDefined();
    }
    const viewState = harness.get(AttentionCapabilities.ViewState);
    expect(viewState.get(MeetingView.aspect, Obj.getURI(meeting))).toEqual({ tab: 'call' });
  }, 30_000);
});
