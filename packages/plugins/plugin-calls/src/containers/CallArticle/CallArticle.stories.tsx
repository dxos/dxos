//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import React, { useLayoutEffect } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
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

/** The lobby of a call whose join needs no meeting: it goes straight to a seeded call, under the user's saved name. */
const LobbyStory = () => {
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const identity = Hooks.useCapability(ClientCapabilities.IdentityService);
  useLayoutEffect(() => {
    callManager.join = async () => {
      const name = Option.getOrUndefined(identity.getSnapshot())?.displayName ?? '';
      const named = { ...self, name };
      callManager._setState(makeCallState(named, [named, makeUser('bob', 'Bob')]));
    };
  }, [callManager, identity]);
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

/** A user without a display name is asked for one on Join, and is in the call once they save it. */
export const WithoutDisplayName: Story = {
  render: LobbyStory,
  decorators: [withCallManager({ plugins: [StorybookPlugin.make({})] })],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const join = await body.findByRole('button', { name: 'Join' }, { timeout: 20_000 });
    // Disabled until the transport is contributed.
    await waitFor(() => expect(join).toBeEnabled(), { timeout: 10_000 });
    await userEvent.click(join);
    const dialog = within(await body.findByTestId('calls.displayName.dialog', undefined, { timeout: 10_000 }));
    await expect(body.queryByTestId('call.toolbar.leave')).toBeNull();

    const input = await dialog.findByRole('textbox');
    // A blank name is no name, so Enter leaves the dialog open.
    await userEvent.type(input, '  {Enter}');
    await expect(body.queryByTestId('call.toolbar.leave')).toBeNull();
    await userEvent.clear(input);
    await userEvent.type(input, 'Dana{Enter}');
    await body.findByTestId('call.toolbar.leave', undefined, { timeout: 10_000 });
    await body.findByText('Dana (You)');
    await waitFor(() => expect(body.queryByTestId('calls.displayName.dialog')).toBeNull());
  },
};
