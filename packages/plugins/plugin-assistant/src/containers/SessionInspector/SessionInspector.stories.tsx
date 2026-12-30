//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { RoutinePlugin } from '@dxos/plugin-routine/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { translations as chatTranslations } from '@dxos/react-ui-assistant';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Message } from '@dxos/types';

import * as AssistantPlugin from '#meta';
import { translations } from '#translations';
import { AssistantSurface } from '#types';

import { SEEDED_MODEL, seedSessionThreads } from '../../testing/session-threads.ts';

const AGENT = 'Gardener';
const SESSION = 'Watering plan';
const LOOSE_SESSION = 'Loose notes';

const seed = Effect.gen(function* () {
  const agent = yield* Database.add(
    Obj.make(Agent.Agent, {
      name: AGENT,
      enabled: true,
      instructions: Ref.make(Instructions.make({ name: AGENT, text: 'Keep the plants alive.' })),
    }),
  );
  const feed = yield* Database.add(Feed.make());
  const session = yield* Database.add(
    Agent.makeSession({ name: SESSION, feed: Ref.make(feed), session: { model: SEEDED_MODEL } }),
  );
  Obj.setParent(session, agent);
  yield* seedSessionThreads(feed);

  const looseFeed = yield* Database.add(Feed.make());
  yield* Database.add(Agent.makeSession({ name: LOOSE_SESSION, feed: Ref.make(looseFeed) }));
  yield* TrajectoryStore.appendExchange(looseFeed, {
    prompt: 'Remember the shears.',
    reply: `Noted.\n\n![Agent](${Obj.getURI(agent)})`,
  });
  yield* Database.flush();
});

/** The inspector as another plugin shows it: through its surface role. */
const DefaultStory = () => {
  const [space] = useSpaces();
  return space ? <Surface.Surface type={AssistantSurface.SessionInspector} data={{ space }} limit={1} /> : <Loading />;
};

const meta = {
  title: 'plugins/plugin-assistant/containers/SessionInspector',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [
            Agent.Agent,
            Agent.Session,
            Instructions.Instructions,
            Text.Text,
            Feed.Feed,
            Message.Message,
            Trajectory.Event,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              yield* seed.pipe(Effect.provide(Database.layer(space.db)), Effect.orDie);
            }),
        }),
        AssistantPlugin.make(),
        RoutinePlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...chatTranslations],
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing selected yet; sessions are closed, since opening one reads its feed. */
export const Default: Story = {};

/** Walks the tree from the agent to each thread, and through the tabs. */
export const TestSelect: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (name: string) => canvas.findByText(name, { selector: '.dx-tree-item-text' }, { timeout: 20_000 });
    const openTab = async (id: string) => userEvent.click(await canvas.findByTestId(`assistant.inspector.tab.${id}`));
    const panel = (id: string) => canvas.findByTestId(`assistant.inspector.panel.${id}`);
    const shows = async (id: string, ...texts: string[]) => {
      const element = await panel(id);
      await waitFor(
        async () => {
          for (const text of texts) {
            await expect(element.textContent ?? '').toContain(text);
          }
        },
        { timeout: 10_000 },
      );
      return element;
    };

    // No thread is listed until its session is opened.
    await row(SESSION);
    await expect(canvas.queryAllByTestId('assistant.inspector.row.thread')).toHaveLength(0);

    await userEvent.click(await row(AGENT));
    await shows('details', AGENT, 'Enabled');
    await expect(canvas.queryByTestId('assistant.inspector.tab.chat')).toBeNull();

    await userEvent.click(await row(SESSION));
    await shows('details', SESSION, SEEDED_MODEL);
    await openTab('state');
    await shows('state', 'Now order the seeds.', 'Check the soil.');
    await openTab('usage');
    await shows('usage', '4,900');

    // Only a thread that is active or failed carries a status.
    const threadRows = canvas.getAllByTestId('assistant.inspector.row.thread').map((element) => element.textContent);
    await expect(threadRows).toEqual(['Main', 'Check the weather', 'Research fernsRunning']);

    // Each thread shows its own messages only.
    await userEvent.click(await row('Check the weather'));
    await shows('usage', '1,200');
    await openTab('chat');
    const light = await shows('chat', 'Will it rain tomorrow?', 'Rain is likely in the morning.');
    await expect(light.textContent ?? '').not.toContain('A fern and a rose.');

    await userEvent.click(await row('Research ferns'));
    await shows('chat', 'Ferns want moist soil at all times.');
    await openTab('details');
    await shows('details', 'Subagent', 'Running', 'Research ferns');

    await userEvent.click(await row('Main'));
    await openTab('context');
    await shows('context', 'Context window');
    await openTab('events');
    await shows('events', 'turnBegin', 'promptConsume');
    await openTab('chat');
    const main = await shows('chat', 'A fern and a rose.', 'Now order the seeds.');
    // Nothing in the thread can act on the session.
    for (const action of ['chat.send-now', 'chat.remove', 'chat.rewind', 'chat.fork']) {
      await expect(canvas.queryAllByTestId(action)).toHaveLength(0);
    }
    await expect(main.textContent ?? '').not.toContain('Rain is likely in the morning.');

    // A session no agent owns sits in a group of its own.
    await canvas.findByText('Sessions without an agent');
    await userEvent.click(await row(LOOSE_SESSION));
    await openTab('events');
    await shows('events', 'Remember the shears.');

    // An embedded object is named, and none of its fields can be edited.
    const [, looseMain] = await waitFor(async () => {
      const rows = canvas.getAllByText('Main', { selector: '.dx-tree-item-text' });
      await expect(rows).toHaveLength(2);
      return rows;
    });
    await userEvent.click(looseMain);
    await openTab('chat');
    await shows('chat', 'Noted.');
    const card = await canvas.findByTestId('assistant.inspector.object');
    await waitFor(() => expect(card.textContent ?? '').toContain(AGENT));
    await expect(card.querySelectorAll('input, textarea, button')).toHaveLength(0);
  },
};
