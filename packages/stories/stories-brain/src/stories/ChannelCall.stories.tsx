//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren, useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { MemoryEdgeFeeds, MemoryEdgeInbox } from '@dxos/client-services/testing';
import { Database, DXN, Feed, Filter } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import { ClientPluginManager, useTestAccount } from '@dxos/plugin-client/testing';
import { translations as deckTranslations } from '@dxos/plugin-deck/translations';
import * as MessengerPlugin from '@dxos/plugin-messenger/MessengerPlugin';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';
import { ProfileDocumentSchema } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { Config } from '@dxos/react-client';
import { useQuery, useSpace, useSpaces } from '@dxos/react-client/echo';
import { useClientStory, withMultiClientProvider } from '@dxos/react-client/testing';
import { withAttention } from '@dxos/react-ui-attention/testing';
import { withMosaic } from '@dxos/react-ui-mosaic/testing';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import * as CompanionLayout from '@dxos/storybook-testing/CompanionLayout';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Channel, Message, Task, Thread } from '@dxos/types';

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

const TYPES = [Channel.Channel, Feed.Feed, Message.Message, Task.Task, Thread.Thread];

/** What a message can link to. */
const TASK_TITLE = 'Separate queue for uploads';

/** One message a minute from `start`. */
const createMessages = (lines: Line[], start: number) =>
  lines.map(({ sender, text }, index) =>
    Message.make({
      created: new Date(start + index * 60_000).toISOString(),
      sender: { role: 'user', ...sender },
      blocks: [{ _tag: 'text', text }],
    }),
  );

const seed = async ({ space }: Pick<StoryHarness.InitProps, 'space'>) => {
  space.db.add(Task.make({ title: TASK_TITLE }));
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

const AGENT_STEP = 'Searching messages…';
const AGENT_REPLY = 'Three retries, ten seconds apart, then the file is marked as failed.';

/** Answers as the assistant would, with no model behind it. */
const FakeAgentPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.storybook.plugin.fakeAgent'), name: 'Fake agent' }),
).pipe(
  Plugin.addModule({
    id: 'agent',
    provides: [AppCapabilities.ChatAgentRunner],
    activatesOn: ActivationEvents.Startup,
    activate: () =>
      Effect.succeed(
        Capability.contribute(AppCapabilities.ChatAgentRunner, {
          run: ({ onStatus }) =>
            Effect.gen(function* () {
              yield* Effect.sleep(1_500);
              onStatus?.(AGENT_STEP);
              yield* Effect.sleep(3_000);
              return AGENT_REPLY;
            }),
        }),
      ),
  }),
  Plugin.make,
);

/** Who starts the call. */
const CALLER = 'Dana';

type DecoratorOptions = Pick<StoryHarness.Options, 'config' | 'Wrapper'> & {
  /** Leaves the caller without a display name, which starting a call then asks for. */
  unnamed?: boolean;
};

const decorators = ({ unnamed, ...options }: DecoratorOptions) => [
  withMosaic(),
  ...StoryHarness.decorators({
    types: TYPES,
    plugins: [SpacePlugin.make({}), CallsPlugin.make(), ThreadPlugin.make(), FakeAgentPlugin()],
    onInit: async (props) => {
      if (!unnamed) {
        await props.client.halo.updateProfile(create(ProfileDocumentSchema, { displayName: CALLER }));
      }
      await seed(props);
    },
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

const TEAM = ['Alice', 'Bob'];

const INBOX = { id: 'inbox', subject: 'messenger' };

/** One person's channel, over their inbox. */
const MentionsStory = () => {
  const { spaceId } = useClientStory();
  const space = useSpace(spaceId);
  const [channel] = useQuery(space?.db, Filter.type(Channel.Channel));
  if (!channel) {
    return <Loading data={{ space: !!space, channel: !!channel }} />;
  }

  return (
    <div className='dx-cover grid grid-rows-[minmax(0,1fr)_16rem] divide-y divide-separator'>
      <Surface.Surface type={AppSurface.Article} data={{ subject: channel, attendableId: channel.id }} limit={1} />
      <Surface.Surface type={AppSurface.deckCompanion('messenger')} data={INBOX} limit={1} />
    </div>
  );
};

const TeamPlugins = ({ index, children }: PropsWithChildren<{ index: number }>) => (
  <ClientPluginManager
    id={`mentions-${index}`}
    // The inbox is kept in the settings space, which the app creates on first run.
    clientOptions={{
      onClientInitialized: ({ client }) =>
        AppSpace.getSettingsSpace(client) ? Effect.void : AppSpace.setupIdentitySpaces(client).pipe(Effect.asVoid),
    }}
    plugins={() => [
      ...CorePlugins.make(),
      SpacePlugin.make({}),
      StorybookPlugin.make({}),
      MessengerPlugin.make(),
      ThreadPlugin.make(),
    ]}
  >
    {children}
  </ClientPluginManager>
);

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
const SIMULATED = {
  config: new Config({ runtime: { services: { edge: { url: 'http://edge.invalid' } } } }),
  Wrapper: SimulatedCall,
};

const simulated = decorators(SIMULATED);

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

/** A channel opens with the caret in its input. */
export const FocusTest: Story = {
  decorators: simulated,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId('thread.reply', undefined, { timeout: 30_000 });
    await waitFor(() => expect(within(field).getByRole('textbox')).toHaveFocus());
  },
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

/** A caller without a display name is asked for one: Cancel joins nothing, and a name saved with Enter joins the call. */
export const DisplayNameTest: Story = {
  decorators: decorators({ ...SIMULATED, unnamed: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const start = () => canvas.findByRole('button', { name: 'Start video call' }, { timeout: 30_000 });
    const openDialog = async () => {
      await userEvent.click(await start());
      return within(await body.findByTestId('calls.displayName.dialog', undefined, { timeout: 10_000 }));
    };

    const cancelled = await openDialog();
    await userEvent.click(cancelled.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(body.queryByTestId('calls.displayName.dialog')).toBeNull());
    await expect(canvas.queryByRole('button', { name: 'Leave' })).toBeNull();

    const dialog = await openDialog();
    await expect(canvas.queryByRole('button', { name: 'Leave' })).toBeNull();
    // Typed without a click, as someone who starts on their name at once does.
    const input = await dialog.findByRole('textbox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.keyboard(`${CALLER}{Enter}`);
    await canvas.findByRole('button', { name: 'Leave' }, { timeout: 10_000 });
    await canvas.findByText(`${CALLER} (You)`);
    await waitFor(() => expect(body.queryByTestId('calls.displayName.dialog')).toBeNull());
  },
};

/**
 * Alice and Bob in one channel: `@` offers people, `+` objects and `/` commands, and a mention reaches the other
 * person's inbox. In-memory relays stand in for EDGE, so both see the same messages.
 */
export const Mentions: Story = {
  render: MentionsStory,
  decorators: [
    withMultiClientProvider({
      numClients: TEAM.length,
      createIdentity: true,
      createSpace: true,
      inboxRelay: new MemoryEdgeInbox(),
      feedRelay: new MemoryEdgeFeeds(),
      types: TYPES,
      onInitialized: async (client, index) => {
        await client.halo.createIdentity(create(ProfileDocumentSchema, { displayName: TEAM[index] }));
      },
      onCreateSpace: seed,
      wrapper: TeamPlugins,
    }),
    withAttention(),
    withMosaic(),
    withLayout({ layout: 'fullscreen' }),
    withTheme(),
  ],
};

/** Alice mentions Bob and links a task: the message shows both in each channel, and only Bob is alerted. */
export const MentionsTest: Story = {
  ...Mentions,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByTestId('thread.reply')).toHaveLength(2), { timeout: 60_000 });
    const [alice] = canvas.getAllByTestId('thread.reply');
    const input = within(alice).getByRole('textbox');
    const option = (label: string) => within(document.body).queryByText(label, { selector: '.dx-menu-item-text' });

    await userEvent.click(input);
    await userEvent.keyboard('@bo');
    await waitFor(() => expect(option('Bob')).toBeVisible(), { timeout: 10_000 });
    await expect(option('Alice')).toBeNull();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(alice).toHaveTextContent('@Bob'));

    await userEvent.keyboard('can you take +uploads');
    await waitFor(() => expect(option(TASK_TITLE)).toBeVisible(), { timeout: 10_000 });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(alice.querySelector('dx-anchor[eid]')).toHaveTextContent(TASK_TITLE));
    await userEvent.keyboard('{Enter}');

    const alerts = await canvas.findAllByTestId('messenger.notification', undefined, { timeout: 30_000 });
    await expect(alerts).toHaveLength(1);
    await expect(alerts[0]).toHaveTextContent('You were mentioned in engineering');
    await expect(alerts[0]).toHaveTextContent(`@Bob can you take ${TASK_TITLE}`);
    await waitFor(
      async () => {
        const sent = canvas
          .getAllByTestId('thread.message')
          .filter((message) => message.textContent?.includes('@Bob can you take'));
        await expect(sent).toHaveLength(TEAM.length);
        for (const message of sent) {
          await expect(message.querySelector('dx-anchor[eid]')).toHaveTextContent(TASK_TITLE);
        }
      },
      { timeout: 10_000 },
    );
  },
};

/** `+1` is a reply rather than a search for an object, and `/call` starts a call. */
export const CommandTest: Story = {
  decorators: simulated,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId('thread.reply', undefined, { timeout: 30_000 });
    await canvas.findByRole('button', { name: 'Start video call' }, { timeout: 10_000 });
    const count = canvas.getAllByTestId('thread.message').length;
    await userEvent.click(within(field).getByRole('textbox'));
    await userEvent.keyboard('+1{Enter}');
    await waitFor(() => expect(canvas.getAllByTestId('thread.message').length).toBeGreaterThan(count));
    await waitFor(() => expect(canvas.getAllByTestId('thread.message').at(-1)).toHaveTextContent('+1'));

    await userEvent.keyboard('/ca');
    await waitFor(() =>
      expect(within(document.body).queryByText('Start video call', { selector: '.dx-menu-item-text' })).toBeVisible(),
    );
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('button', { name: 'Leave' }, { timeout: 10_000 });
    await expect(canvas.queryByText('/ca')).toBeNull();
  },
};

/** `@Kai` is offered with the people; a message that mentions it shows that it works, then its reply in that place. */
export const AgentTest: Story = {
  decorators: simulated,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const option = () => within(document.body).queryByText('Kai', { selector: '.dx-menu-item-text' });
    const field = await canvas.findByTestId('thread.reply', undefined, { timeout: 30_000 });
    await canvas.findByText(/Can someone start a call/, undefined, { timeout: 10_000 });
    const count = canvas.getAllByTestId('thread.message').length;
    await userEvent.click(within(field).getByRole('textbox'));
    await userEvent.keyboard('@ka');
    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('what did we decide on retries?{Enter}');

    const last = () => canvas.getAllByTestId('thread.message').at(-1);
    await waitFor(() => expect(last()).toHaveTextContent('Working on it…'), { timeout: 10_000 });
    await waitFor(() => expect(last()).toHaveTextContent(AGENT_STEP), { timeout: 10_000 });
    await waitFor(() => expect(last()).toHaveTextContent(AGENT_REPLY), { timeout: 10_000 });
    await expect(canvas.queryByTestId('thread.message.stop')).toBeNull();
    await expect(last()).toHaveTextContent('Kai');
    await expect(canvas.queryByText('Working on it…')).toBeNull();
    await expect(canvas.getAllByTestId('thread.message').length).toBeGreaterThan(count);

    // Typed in full rather than picked, a name ends the menu at the space after it.
    await userEvent.keyboard('@kai');
    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.keyboard(' ');
    await waitFor(() => expect(option()).toBeNull());
  },
};

/** The toolbar of a message that waits for the assistant's reply stops the turn. */
export const StopTest: Story = {
  decorators: simulated,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId('thread.reply', undefined, { timeout: 30_000 });
    await canvas.findByText(/Can someone start a call/, undefined, { timeout: 10_000 });
    await userEvent.click(within(field).getByRole('textbox'));
    await userEvent.keyboard('@Kai what did we decide?{Enter}');

    const stop = await canvas.findByTestId('thread.message.stop', undefined, { timeout: 10_000 });
    // Focus reveals the toolbar, which otherwise lets the pointer through.
    stop.focus();
    await userEvent.click(stop);
    const last = () => canvas.getAllByTestId('thread.message').at(-1);
    await waitFor(() => expect(last()).toHaveTextContent('Stopped.'));
    await expect(canvas.queryByTestId('thread.message.stop')).toBeNull();
    // Longer than the reply would have taken.
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    await expect(last()).toHaveTextContent('Stopped.');
    await expect(canvas.queryByText(AGENT_REPLY)).toBeNull();
  },
};

/** A reply goes through the channel's backend, and comes back naming the message it answers. */
export const ReplyTest: Story = {
  decorators: simulated,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId('thread.reply', undefined, { timeout: 30_000 });
    const question = await canvas.findByText(/Can someone start a call/, undefined, { timeout: 10_000 });
    const original = question.closest<HTMLElement>('[data-testid="thread.message"]');
    invariant(original);
    // Focus reveals the message's toolbar, which otherwise lets the pointer through.
    const reply = within(original).getByTestId('thread.message.reply');
    reply.focus();
    await userEvent.click(reply);
    await within(field).findByText(/^Replying to /);
    await waitFor(() => expect(within(field).getByRole('textbox')).toHaveFocus());
    await userEvent.keyboard('On my way{Enter}');

    const quote = await canvas.findByTestId('thread.message.quote', undefined, { timeout: 10_000 });
    await expect(quote).toHaveTextContent(/Can someone start a call/);
    await expect(quote.closest('[data-testid="thread.message"]')).toHaveTextContent(/On my way$/);
    await expect(within(field).queryByText(/^Replying to /)).toBeNull();
  },
};
