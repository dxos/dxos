//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { useCallback, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AiService } from '@dxos/ai';
import { AiServiceTestingPreset, ScriptedLanguageModel } from '@dxos/ai/testing';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { ScriptedExtractor } from '@dxos/pipeline-conversation/testing';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as BrainOperation from '@dxos/plugin-brain/BrainOperation';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as ConversationRoutine from '@dxos/plugin-brain/ConversationRoutine';
import { translations as deckTranslations } from '@dxos/plugin-deck/translations';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { InboxPlugin } from '@dxos/plugin-inbox/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as ThreadPlugin from '@dxos/plugin-thread/ThreadPlugin';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import { withMosaic } from '@dxos/react-ui-mosaic/testing';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import { Loading } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as CompanionLayout from '@dxos/storybook-testing/CompanionLayout';
import * as StoryAiPlugin from '@dxos/storybook-testing/StoryAiPlugin';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Channel, Message, Organization, Person, Thread } from '@dxos/types';

const COMPANIONS = ['insights'];

const LUCIA = { name: 'Lucía Ferreira', email: 'lucia@example.com' };
const BEN = { name: 'Ben Achterberg', email: 'ben@example.com' };
const NORA = { name: 'Nora Lindqvist', email: 'nora@example.com' };

type Line = { sender: { name: string; email: string }; text: string };

/** Said before anyone turned extraction on, so never read for facts. */
const CHAT: Line[] = [
  { sender: LUCIA, text: 'The importer drops attachments over 10 MB. Two customers hit it this week.' },
  { sender: BEN, text: 'Uploads could get their own queue. Sync should never wait for a file.' },
];

/** What the assistant is asked about; each claim about a company, a place or a person is then corrected by someone else. */
const DISCUSSION: Line[] = [
  { sender: LUCIA, text: 'Priya owns the billing page.' },
  { sender: NORA, text: 'Priya works at Northpine. She could introduce us to their finance team.' },
  { sender: BEN, text: 'That is out of date, Nora. Priya works at Okapi. She left Northpine in March.' },
  { sender: NORA, text: 'Then we should visit. Okapi is based in Lisbon.' },
  { sender: LUCIA, text: 'Not Lisbon. Okapi is based in Porto.' },
  { sender: BEN, text: 'Idris leads the Northpine rollout. Northpine needs 40 TB of storage.' },
  { sender: NORA, text: 'It is not Idris any more. Mei leads the Northpine rollout. Idris moved to Halden Labs.' },
  { sender: LUCIA, text: 'Halden Labs is based in Oslo. Halden Labs prefers annual billing.' },
];

/** What the scripted reader takes the names in `DISCUSSION` for, as a model would. */
const KINDS: Record<string, 'person' | 'org' | 'place'> = {
  'Priya': 'person',
  'Idris': 'person',
  'Mei': 'person',
  'Northpine': 'org',
  'Okapi': 'org',
  'Halden Labs': 'org',
  'Lisbon': 'place',
  'Porto': 'place',
  'Oslo': 'place',
};

const ORGANIZATIONS = ['Northpine', 'Okapi', 'Halden Labs'];

/** The space's contacts, which the names in a conversation are matched to; `at` is their employer as the space has it. */
const PEOPLE: { fullName: string; preferredName?: string; email: string; at?: string }[] = [
  { fullName: LUCIA.name, preferredName: 'Lucía', email: LUCIA.email },
  { fullName: BEN.name, preferredName: 'Ben', email: BEN.email },
  { fullName: NORA.name, preferredName: 'Nora', email: NORA.email, at: 'Northpine' },
  { fullName: 'Priya Raman', preferredName: 'Priya', email: 'priya@example.com' },
  { fullName: 'Idris Okafor', preferredName: 'Idris', email: 'idris@example.com' },
  { fullName: 'Mei Tanaka', preferredName: 'Mei', email: 'mei@example.com', at: 'Northpine' },
];

const SMALL_TALK = [
  'Morning all',
  'Hi!',
  'Coffee?',
  'Yes please',
  'Back in ten',
  'Anyone else hearing the drilling?',
  'All morning',
  'Headphones on then',
  'Same',
  'Lunch at noon?',
  'Sounds good',
  'The usual place?',
];

const TALK: Line[] = [...SMALL_TALK, ...SMALL_TALK].map((text, index) => ({ sender: index % 2 ? BEN : NORA, text }));

type EmailThread = { id: string; subject: string; first: Line; next: Line[] };

const THREADS: EmailThread[] = [
  {
    id: 'thread-storage',
    subject: 'Storage pricing',
    first: { sender: NORA, text: 'Hi, could you send me the storage plan before Friday?' },
    next: [
      {
        sender: BEN,
        text: 'Hi Nora,\n\nNorthpine needs 40 TB of storage. We decided to waive the setup fee.\n\n-- \nBen',
      },
      {
        sender: NORA,
        text: 'Thanks. Northpine prefers annual billing.\n\nOn Tue, 3 Mar 2026 at 10:12, Ben Achterberg <ben@example.com> wrote:\n> Northpine needs 40 TB of storage.',
      },
    ],
  },
  {
    id: 'thread-importer',
    subject: 'Importer rollout',
    first: { sender: LUCIA, text: 'When does the importer reach the first ten customers?' },
    next: [
      { sender: BEN, text: 'Priya owns the importer rollout. It depends on the new upload queue.' },
      { sender: LUCIA, text: 'Good. Okapi moved to the beta group.' },
    ],
  },
];

const makeEmail = ({ id, subject }: EmailThread, { sender, text }: Line, created = new Date()) =>
  Message.make({
    created: created.toISOString(),
    sender,
    threadId: id,
    properties: { subject },
    blocks: [{ _tag: 'text', text }],
  });

const hourAgo = () => new Date(Date.now() - 3_600_000);

/** Adds the contacts, but for the people and organizations named in `without`. */
const seedDirectory = (
  { space }: Pick<StoryHarness.InitProps, 'space'>,
  { without = [] }: { without?: readonly string[] } = {},
) => {
  const organizations = new Map(
    ORGANIZATIONS.filter((name) => !without.includes(name)).map(
      (name) => [name, space.db.add(Organization.make({ name }))] as const,
    ),
  );
  const people = PEOPLE.filter(({ preferredName }) => !preferredName || !without.includes(preferredName));
  for (const { fullName, preferredName, email, at } of people) {
    const organization = at && organizations.get(at);
    space.db.add(
      Person.make({
        fullName,
        preferredName,
        emails: [{ value: email }],
        ...(organization ? { organization: Ref.make(organization) } : {}),
      }),
    );
  }
};

const seedChat = async ({ space }: Pick<StoryHarness.InitProps, 'space'>) => {
  seedDirectory({ space });
  const channel = space.db.add(Channel.make({ name: 'engineering' }));
  await channel.backend.config.load();
  const feed = Channel.getFeed(channel);
  invariant(feed, 'Channel is not feed-backed');
  const messages = CHAT.map(({ sender, text }, index) =>
    Message.make({
      created: new Date(hourAgo().getTime() + index * 60_000).toISOString(),
      sender: { role: 'user', ...sender },
      blocks: [{ _tag: 'text', text }],
    }),
  );
  await EffectEx.runPromise(Feed.append(feed, messages).pipe(Effect.provide(Database.layer(space.db))));
};

/** A chat whose messages are already being read for facts, so that an early one is a fact by the time it scrolls away. */
const seedReadChat = async ({ space }: Pick<StoryHarness.InitProps, 'space'>) => {
  seedDirectory({ space });
  await seedReading({ space }, [...DISCUSSION, ...TALK]);
};

/** A chat being read whose messages name some people and organizations the space has no contact for. */
const seedEntities = async ({ space }: Pick<StoryHarness.InitProps, 'space'>) => {
  seedDirectory({ space }, { without: ['Idris', 'Mei', 'Halden Labs'] });
  await seedReading({ space }, DISCUSSION);
};

const seedReading = async ({ space }: Pick<StoryHarness.InitProps, 'space'>, lines: readonly Line[]) => {
  const channel = space.db.add(Channel.make({ name: 'engineering' }));
  await channel.backend.config.load();
  const feed = Channel.getFeed(channel);
  invariant(feed, 'Channel is not feed-backed');
  await EffectEx.runPromise(
    Effect.gen(function* () {
      yield* ConversationRoutine.enable(channel, { remote: false });
      const start = Date.now();
      yield* Feed.append(
        feed,
        lines.map(({ sender, text }, index) =>
          Message.make({
            created: new Date(start + index).toISOString(),
            sender: { role: 'user', ...sender },
            blocks: [{ _tag: 'text', text }],
          }),
        ),
      );
    }).pipe(Effect.provide(Database.layer(space.db))),
  );
};

const seedEmail = async ({ space }: Pick<StoryHarness.InitProps, 'space'>) => {
  seedDirectory({ space });
  const mailbox = space.db.add(Mailbox.make({ name: 'Support' }));
  const feed = await mailbox.feed.load();
  const messages = THREADS.map((thread) => makeEmail(thread, thread.first, hourAgo()));
  await EffectEx.runPromise(Feed.append(feed, messages).pipe(Effect.provide(Database.layer(space.db))));
};

/** Finds "X works on Y" sentences; everything else, from the routine to the memory, is what the app runs. */
const scripted = () => ScriptedLanguageModel.scriptedAiService(ScriptedExtractor.make());

/** As `scripted`, and says what kind of thing each name in `KINDS` is. */
const scriptedEntities = () =>
  ScriptedLanguageModel.scriptedAiService(
    ScriptedExtractor.make((text, author) =>
      ScriptedExtractor.readSentences(text, author).map((statement) => ({
        ...statement,
        subjectType: KINDS[statement.subject],
        objectType: KINDS[statement.object],
      })),
    ),
  );

/** A real model on EDGE. */
const live = () => AiServiceTestingPreset('edge-remote').pipe(Layer.orDie);

const QUERY_FACTS = Skill.toolName(BrainOperation.QueryFacts);

/** Reads facts as `scripted` does, and answers a mention with what the fact lookup returned and nothing else. */
const scriptedAssistant = ScriptedLanguageModel.scriptedAiServiceMiddleware((request) => {
  if (!request.text.includes('The last message mentions you')) {
    return ScriptedExtractor.make()(request);
  }
  const lookup = request.prompt.content.find(({ role }) => role === 'tool');
  if (!lookup && request.tools.includes(QUERY_FACTS)) {
    return { parts: [ScriptedLanguageModel.toolCall(QUERY_FACTS, { entity: 'Priya' })] };
  }
  const found = JSON.stringify(lookup ?? '').includes('the billing page');
  return { parts: [ScriptedLanguageModel.text(found ? 'Priya owns the billing page.' : 'I do not know.')] };
});

/** A real model on EDGE behind the assistant's own service; a client with EDGE would leave the reading to it. */
const liveAssistant = (upstream: AiService.Service): AiService.Service => ({
  ...upstream,
  languageModel: (model, options) =>
    Layer.unwrap(Effect.map(AiService.AiService, (service) => service.languageModel(model, options))).pipe(
      Layer.provide(live()),
    ),
});

const assistantDecorators = (aiServiceMiddleware: (upstream: AiService.Service) => AiService.Service) => [
  withMosaic(),
  ...StoryHarness.decorators({
    types: [Channel.Channel, Feed.Feed, Message.Message, Organization.Organization, Person.Person, Thread.Thread],
    plugins: [
      SpacePlugin.make({}),
      PreviewPlugin.make(),
      RoutinePlugin.make(),
      ThreadPlugin.make(),
      InboxPlugin.make(),
      BrainPlugin.make(),
      AssistantPlugin.make({ aiServiceMiddleware }),
    ],
    onInit: seedReadChat,
  }),
];

const decorators = (seed: NonNullable<StoryHarness.Options['onInit']>, ai: StoryAiPlugin.Options['ai']) => [
  withMosaic(),
  ...StoryHarness.decorators({
    types: [
      Channel.Channel,
      Feed.Feed,
      Mailbox.Mailbox,
      Message.Message,
      Organization.Organization,
      Person.Person,
      Thread.Thread,
    ],
    plugins: [
      SpacePlugin.make({}),
      PreviewPlugin.make(),
      RoutinePlugin.make(),
      ThreadPlugin.make(),
      InboxPlugin.make(),
      BrainPlugin.make(),
      StoryAiPlugin.make({ ai }),
    ],
    onInit: seed,
  }),
];

/** A chat with the facts read from it beside it. */
const ChatStory = () => {
  const [space] = useSpaces();
  const [channel] = useQuery(space?.db, Filter.type(Channel.Channel));
  if (!channel) {
    return <Loading data={{ space: !!space, channel: !!channel }} />;
  }

  return <CompanionLayout.Root subject={channel} variants={COMPANIONS} />;
};

/** One email thread of a mailbox with the facts read from that thread beside it, and a button that delivers its next email. */
const EmailStory = () => {
  const [space] = useSpaces();
  const [mailbox] = useQuery(space?.db, Filter.type(Mailbox.Mailbox));
  const feed = mailbox?.feed.target;
  const emails = useQuery(
    space?.db,
    feed ? Query.select(Filter.type(Message.Message)).from(feed) : Query.select(Filter.nothing()),
  );
  const [threadId, setThreadId] = useState(THREADS[0].id);
  const thread = THREADS.find(({ id }) => id === threadId) ?? THREADS[0];
  const received = emails.filter((email) => Obj.instanceOf(Message.Message, email) && email.threadId === thread.id);
  // The thread's first email stands for the thread, as the one opened from the mailbox does.
  const subject = received
    .filter((email) => Obj.instanceOf(Message.Message, email))
    .sort((left, right) => left.created.localeCompare(right.created))
    .at(0);
  const next = thread.next.at(received.length - 1);
  const pending = received.length <= thread.next.length;

  const handleReceive = useCallback(() => {
    if (space && feed && next) {
      void EffectEx.runPromise(
        Feed.append(feed, [makeEmail(thread, next)]).pipe(Effect.provide(Database.layer(space.db))),
      );
    }
  }, [space, feed, thread, next]);

  if (!space || !mailbox || !subject) {
    return <Loading data={{ space: !!space, mailbox: !!mailbox, email: !!subject }} />;
  }

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          {THREADS.map(({ id, subject }) => (
            <Button.Root
              key={id}
              label={subject}
              variant={id === threadId ? 'primary' : 'default'}
              onClick={() => setThreadId(id)}
            />
          ))}
          <Button.Root
            icon='ph--envelope-simple--regular'
            label='Receive next email'
            disabled={!pending}
            onClick={handleReceive}
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <CompanionLayout.Root
          key={subject.id}
          subject={subject}
          attendableId={GraphPath.getSpacePath(
            space.id,
            GraphPath.GroupSegments.communications,
            'mailboxes',
            mailbox.id,
            subject.id,
          )}
          variants={COMPANIONS}
        />
      </Panel.Body>
    </Panel.Root>
  );
};

const meta = {
  title: 'stories/stories-brain/ConversationFacts',
  render: ChatStory,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: deckTranslations,
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Press Start, then type a line such as "I own the billing page". */
export const Chat: Story = { decorators: decorators(seedChat, scripted) };

/** Press Start, then Receive next email. */
export const Email: Story = { render: EmailStory, decorators: decorators(seedEmail, scripted) };

/** Ask "@Kai what does Priya own?". The assistant is not given the messages that say it, so it looks the facts up. */
export const Assistant: Story = { decorators: assistantDecorators(scriptedAssistant) };

/**
 * People, organizations and places are found in the messages. Priya, Northpine and Okapi are contacts of the space and
 * are linked to them; Idris, Mei and Halden Labs are not, so they stay names. Insights and its Pipeline tab list them.
 */
export const Entities: Story = { decorators: decorators(seedEntities, scriptedEntities) };

/** As `Chat`, with a model on EDGE reading the messages. */
export const LiveChat: Story = { decorators: decorators(seedChat, live), tags: ['!test'] };

/** As `Email`, with a model on EDGE reading the messages. */
export const LiveEmail: Story = { ...Email, decorators: decorators(seedEmail, live), tags: ['!test'] };

/**
 * As `Assistant`, with a model on EDGE that reads the messages and answers. Ask also about something that was
 * corrected, such as "@Kai where is Okapi based?".
 */
export const LiveAssistant: Story = { decorators: assistantDecorators(liveAssistant), tags: ['!test'] };

/** As `Entities`, with a model on EDGE reading the messages. */
export const LiveEntities: Story = { decorators: decorators(seedEntities, live), tags: ['!test'] };

const BOOT = { timeout: 45_000 };
const RUN = { timeout: 5_000 };

/** Presses the button that starts extraction, and waits until it offers to stop. */
const startExtraction = async (canvas: ReturnType<typeof within>) => {
  const toggle = await canvas.findByTestId('brain.facts.toggle', undefined, BOOT);
  await userEvent.click(toggle);
  await waitFor(() => expect(canvas.getByTestId('brain.facts.toggle')).toHaveTextContent('Stop'), RUN);
};

/** A sent message shows its facts; an edit replaces them and a delete removes them, and earlier messages stay unread. */
export const TestChat: Story = {
  ...Chat,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await startExtraction(canvas);
    const companion = within(await canvas.findByTestId('deck.companion'));
    await expect(companion.queryAllByTestId('fact-viewer-group')).toHaveLength(0);

    const getInput = () => within(canvas.getByTestId('thread.reply')).getByRole('textbox');
    await userEvent.click(getInput());
    await userEvent.keyboard('Priya owns the billing page{Enter}');
    await companion.findByText('the billing page', undefined, RUN);
    await expect(companion.getAllByTestId('fact-viewer-group')).toHaveLength(1);

    const sent = () => within(canvas.getAllByTestId('thread.message').slice(-1)[0]);
    const press = async (testId: string) => {
      const button = sent().getByTestId(testId);
      // Focus reveals the toolbar, which otherwise lets the pointer through.
      button.focus();
      await userEvent.click(button);
    };
    await press('thread.message.edit');
    // The message is edited in the chat's own input.
    await waitFor(() => expect(getInput()).toHaveTextContent('Priya owns the billing page'));
    await waitFor(() => expect(getInput()).toHaveFocus());
    await userEvent.keyboard('{Backspace>12/}search page{Enter}');
    await waitFor(() =>
      expect(canvas.getAllByTestId('thread.message').slice(-1)[0]).toHaveTextContent('Priya owns the search page'),
    );
    // Here the routine wakes for a new message, and reads the edited one with it.
    await userEvent.click(getInput());
    await userEvent.keyboard('Okapi moved to the beta group{Enter}');
    await companion.findByText('the beta group', undefined, RUN);
    await companion.findByText('the search page', undefined, RUN);
    await waitFor(() => expect(companion.queryByText('the billing page')).toBeNull(), RUN);

    await press('thread.message.delete');
    await waitFor(() => expect(companion.queryByText('the beta group')).toBeNull(), RUN);
    await expect(companion.getByText('the search page')).toBeVisible();
  },
};

/** An email's facts show beside its thread and not beside the mailbox's other thread; quoted text is not read again. */
export const TestEmail: Story = {
  ...Email,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await startExtraction(canvas);
    const companion = () => within(canvas.getByTestId('deck.companion'));
    const receive = () => userEvent.click(canvas.getByRole('button', { name: 'Receive next email' }));

    await receive();
    await waitFor(() => expect(companion().getByText('40 TB of storage')).toBeVisible(), RUN);
    await receive();
    await waitFor(() => expect(companion().getByText('annual billing')).toBeVisible(), RUN);
    await expect(companion().getAllByText('40 TB of storage')).toHaveLength(1);

    // A fact opens the email it was read from, also when it is clicked again after the email was closed.
    const closed = () => canvas.queryAllByTestId('message.expand').map(({ textContent }) => textContent);
    await waitFor(() => expect(closed()).toContain(BEN.name), RUN);
    for (const _ of ['first', 'second']) {
      await userEvent.click(companion().getByText('40 TB of storage'));
      await waitFor(() => expect(closed()).not.toContain(BEN.name), RUN);
      await userEvent.click(canvas.getByRole('button', { name: BEN.name }));
      await waitFor(() => expect(closed()).toContain(BEN.name), RUN);
    }

    await userEvent.click(canvas.getByRole('button', { name: 'Importer rollout' }));
    await waitFor(() => expect(companion().getByTestId('brain.facts.toggle')).toHaveTextContent('Stop'), RUN);
    await receive();
    await waitFor(() => expect(companion().getByText('the importer rollout')).toBeVisible(), RUN);
    await expect(companion().queryByText('40 TB of storage')).toBeNull();
  },
};

/** The assistant answers from a fact read from a message that is no longer among those it is given. */
export const TestAssistant: Story = {
  ...Assistant,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const companion = within(await canvas.findByTestId('deck.companion', undefined, BOOT));
    await companion.findByText('the billing page', undefined, BOOT);
    // Names of the space's contacts are its objects, and what a second speaker corrects is marked as a conflict.
    const row = (text: string) =>
      within(companion.getAllByText(text)[0].closest<HTMLElement>('[role=option]') ?? canvasElement);
    await expect(row('Porto').getByText('Okapi').parentElement).toHaveAttribute('data-entity-kind', 'org');
    await expect(row('the billing page').getByText('Priya').parentElement).toHaveAttribute(
      'data-entity-kind',
      'person',
    );
    await expect(companion.getAllByText('conflict').length).toBeGreaterThan(1);

    await userEvent.click(within(canvas.getByTestId('thread.reply')).getByRole('textbox'));
    await userEvent.keyboard('@Kai what does Priya own?{Enter}');
    await waitFor(
      () =>
        expect(canvas.getAllByTestId('thread.message').slice(-1)[0]).toHaveTextContent('Priya owns the billing page.'),
      { timeout: 20_000 },
    );
  },
};

/** The Pipeline tab shows the run that read the chat, and each name found with whether it is a contact. */
export const TestEntities: Story = {
  ...Entities,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('brain.insights.tab.pipeline', undefined, BOOT));
    await expect(await canvas.findByTestId('brain.pipeline.diagram', undefined, BOOT)).toHaveTextContent(
      'Extract facts',
    );
    await expect(canvas.getByTestId('brain.pipeline.status')).toHaveTextContent('engineering · done');
    await userEvent.click(canvas.getByTestId('brain.pipeline.tab.stats'));
    const names = await canvas.findByTestId('brain.pipeline.entities', undefined, BOOT);
    const cells = (name: string) =>
      within(within(names).getByText(name).closest<HTMLElement>('tr') ?? names)
        .getAllByRole('cell')
        .map(({ textContent }) => textContent)
        .slice(1, 3);
    await waitFor(() => expect(cells('Priya')).toEqual(['Person', 'Linked']), RUN);
    await expect(cells('Okapi')).toEqual(['Organization', 'Linked']);
    await expect(cells('Mei')).toEqual(['Person', '–']);
    await expect(cells('Halden Labs')).toEqual(['Organization', '–']);
    await expect(cells('Porto')).toEqual(['Place', '–']);
    await expect(canvas.getByTestId('brain.pipeline.stats')).toHaveTextContent('Extract facts');

    // In the messages, only the contacts are links, and a link shows the contact's card.
    const message = (text: string) =>
      canvas.getAllByTestId('thread.message').find(({ textContent }) => textContent?.includes(text)) ?? canvasElement;
    const links = (text: string) => [...message(text).querySelectorAll('dx-anchor')].map((link) => link.textContent);
    await waitFor(() => expect(links('owns the billing page')).toEqual(['Priya']), RUN);
    await expect(links('Mei leads')).toEqual(['Northpine']);
    await expect(links('prefers annual billing')).toEqual([]);
    const [link] = message('owns the billing page').querySelectorAll('dx-anchor');
    await userEvent.hover(link);
    await within(document.body).findByText('priya@example.com', undefined, RUN);
  },
};
