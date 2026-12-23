//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren, useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Database, Feed, Filter } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import { useTestAccount } from '@dxos/plugin-client/testing';
import { translations as deckTranslations } from '@dxos/plugin-deck/translations';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';
import { Config } from '@dxos/react-client';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import { withMosaic } from '@dxos/react-ui-mosaic/testing';
import { Loading } from '@dxos/react-ui/testing';
import * as CompanionLayout from '@dxos/storybook-testing/CompanionLayout';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Channel, Message, Thread } from '@dxos/types';

const EDGE_URL = 'https://preview.dxos.network/';
const HUB_URL = new URL('hub/', EDGE_URL).href;

/** The chat, which plugin-thread puts beside the channel while it shows the call. */
const COMPANIONS = ['chat'];

const LUCIA = { name: 'Lucía Ferreira', email: 'lucia@example.com' };
const BEN = { name: 'Ben Achterberg', email: 'ben@example.com' };

type Line = { sender: { name: string; email: string }; text: string };

/** What the channel said the day before. */
const YESTERDAY: Line[] = [
  { sender: BEN, text: 'The new importer is on staging. Please try it with your own mailboxes.' },
  { sender: LUCIA, text: 'Mine came through in about four minutes, labels included.' },
  { sender: BEN, text: 'Good. I will turn it on for the first ten customers tonight.' },
];

/** What the channel said just before the call. */
const TODAY: Line[] = [
  { sender: LUCIA, text: 'The importer drops attachments over 10 MB. Two customers hit it this week.' },
  { sender: BEN, text: 'I can raise the limit, but the upload then blocks the sync worker for about a minute.' },
  { sender: LUCIA, text: 'Could we move uploads to their own queue? Sync should never wait for a file.' },
  { sender: BEN, text: 'Yes, that is the better fix. I need a decision on retries first.' },
  { sender: LUCIA, text: 'Quicker to talk it through. Can someone start a call?' },
];

/** One message a minute from `start`. */
const createMessages = (lines: Line[], start: number) =>
  lines.map(({ sender, text }, index) =>
    Message.make({
      created: new Date(start + index * 60_000).toISOString(),
      sender: { role: 'user', ...sender },
      blocks: [{ _tag: 'text', text }],
    }),
  );

const seed = async ({ space }: StoryHarness.InitProps) => {
  const channel = space.db.add(Channel.make({ name: 'engineering' }));
  await channel.backend.config.load();
  const feed = Channel.getFeed(channel);
  invariant(feed, 'Channel is not feed-backed');
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(10, 0, 0, 0);
  const messages = [
    ...createMessages(YESTERDAY, yesterday.getTime()),
    ...createMessages(TODAY, Date.now() - TODAY.length * 60_000),
  ];
  await EffectEx.runPromise(Feed.append(feed, messages).pipe(Effect.provide(Database.layer(space.db))));
};

/** A call with nobody else in it and no network: a simulation is what keeps the join off EDGE. */
const SimulatedCall = ({ children }: PropsWithChildren) => {
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    callManager.simulate([]).then(
      () => setReady(true),
      (error) => log.catch(error),
    );
    return () => {
      callManager.simulate(undefined).catch((error) => log.catch(error));
    };
  }, [callManager]);

  return ready ? <>{children}</> : <Loading data={{ call: 'preparing' }} />;
};

/** Calls need EDGE signaling, which a preview Hub account authorizes; the cells wait until it is bound. */
const TestAccount = ({ children }: PropsWithChildren) => {
  const account = useTestAccount(HUB_URL);
  if (account !== 'bound') {
    return <Loading data={{ account: account instanceof Error ? account.message : account }} />;
  }

  return <>{children}</>;
};

const decorators = (options: Pick<StoryHarness.Options, 'config' | 'Wrapper'>) => [
  withMosaic(),
  ...StoryHarness.decorators({
    types: [Channel.Channel, Feed.Feed, Message.Message, Thread.Thread],
    plugins: [SpacePlugin.make({}), CallsPlugin.make(), ThreadPlugin.make()],
    onInit: seed,
    ...options,
  }),
];

const DefaultStory = () => {
  const [space] = useSpaces();
  const [channel] = useQuery(space?.db, Filter.type(Channel.Channel));
  if (!channel) {
    return <Loading data={{ space: !!space, channel: !!channel }} />;
  }

  return <CompanionLayout.Root subject={channel} variants={COMPANIONS} />;
};

const meta = {
  title: 'stories/stories-brain/ChannelCall',
  render: DefaultStory,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: deckTranslations,
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

// Calls are offered only where EDGE is configured; the simulation never contacts this one.
const simulated = decorators({
  config: new Config({ runtime: { services: { edge: { url: 'http://edge.invalid' } } } }),
  Wrapper: SimulatedCall,
});

/** Start and leave a call from the channel, with no network. */
export const Default: Story = { decorators: simulated };

/** A real call on preview EDGE. */
export const Live: Story = {
  decorators: decorators({
    // As Composer sets them: the call's swarm needs EDGE signaling.
    config: new Config({
      runtime: {
        client: { edgeFeatures: { signaling: true } },
        services: { edge: { url: EDGE_URL } },
      },
    }),
    Wrapper: TestAccount,
  }),
  // Each render binds a preview Hub account, which CI's smoke run must not do.
  tags: ['!test'],
};

/** The chat moves beside the call when it starts, and back when it ends. */
export const Test: Story = {
  decorators: simulated,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lastMessage = /Can someone start a call/;
    const start = await canvas.findByRole('button', { name: 'Start video call' }, { timeout: 30_000 });
    await canvas.findByText(lastMessage, undefined, { timeout: 10_000 });
    await expect(canvas.queryByTestId('deck.companion')).toBeNull();

    await userEvent.click(start);
    const leave = await canvas.findByRole('button', { name: 'Leave' }, { timeout: 10_000 });
    const companion = await canvas.findByTestId('deck.companion', undefined, { timeout: 10_000 });
    await within(companion).findByText(lastMessage, undefined, { timeout: 10_000 });

    await userEvent.click(leave);
    await canvas.findByRole('button', { name: 'Start video call' }, { timeout: 10_000 });
    await waitFor(() => expect(canvas.queryByTestId('deck.companion')).toBeNull());
    await expect(canvas.getAllByText(lastMessage)).toHaveLength(1);
  },
};
