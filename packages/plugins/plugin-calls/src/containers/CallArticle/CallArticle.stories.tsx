//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import React from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import { withLayout } from '@dxos/react-ui/testing';

import { CallsCapabilities } from '#types';

import { STORY_ROOM_ID, makeCallState, makeUser, useSeedCallManager, withCallManager } from '../../testing/index.ts';
import { CallArticle } from './CallArticle.tsx';

const self = makeUser('self', 'Alice');
const state = makeCallState(self, [self, makeUser('bob', 'Bob'), makeUser('carol', 'Carol', { raisedHand: true })]);

/** Stands in for plugin-meeting's transcription toggle, so the call shows another plugin's item. */
const CallMenuStoryPlugin = Plugin.define({
  profile: { key: 'org.dxos.test.callMenu', name: 'Call menu story' },
}).pipe(
  Plugin.addModule(
    Capability.inlineModule(
      'call-menu-story',
      { requires: [Capabilities.AtomRegistry], provides: [CallsCapabilities.CallMenu] },
      Effect.fnUntraced(function* () {
        const registry = yield* Capability.get(Capabilities.AtomRegistry);
        const transcribing = Atom.make(false).pipe(Atom.keepAlive);
        const items = Atom.family((_roomId: string) =>
          Atom.make((get): CallsCapabilities.CallMenuItem[] => {
            const enabled = get(transcribing);
            return [
              {
                id: 'transcription',
                properties: {
                  label: enabled ? 'Stop transcription' : 'Start transcription',
                  icon: 'ph--subtitles--regular',
                  variant: 'toggle',
                  checked: enabled,
                  testId: 'call.toolbar.transcription',
                },
                run: () => registry.set(transcribing, !enabled),
              },
            ];
          }),
        );
        return Capability.contribute(CallsCapabilities.CallMenu, { items });
      }),
    ),
  ),
  Plugin.make,
);

const DefaultStory = () => {
  useSeedCallManager(state);
  return <CallArticle roomId={STORY_ROOM_ID} />;
};

const meta = {
  title: 'plugins/plugin-calls/containers/CallArticle',
  render: DefaultStory,
  decorators: [withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [withCallManager()],
};

/** Another plugin's item (a transcription toggle) in the call. */
export const WithMenu: Story = {
  decorators: [withCallManager({ plugins: [CallMenuStoryPlugin()] })],
};
