//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Agent from '@dxos/compute/Agent';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Feed, Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as DiscordChannel from '@dxos/plugin-discord/DiscordChannel';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as SystemTags from '@dxos/plugin-inbox/SystemTags';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Tagging } from '@dxos/schema';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import { Channel, Message } from '@dxos/types';

import { type Scene } from '../call.ts';
import { type Boundary, type Demo, type DemoArgs, demoBoundaries } from '../demo.ts';
import { CallSimulator, DemoCell, DemoLegend, roomCell, storyCell, useMeetingView } from '../DemoPanels.tsx';
import { AGENT_NAME } from '../script.ts';
import { type DemoState, useDemo } from '../use-demo.ts';
import { type DiscordServer, deliverToAgent } from './discord.ts';
import { DiscordPanel } from './DiscordPanel.tsx';
import { type SupportWorld } from './jobs.ts';
import { DISCORD_QUESTION, EMAIL, EMAIL_CHAT_NAME, MAILBOX_NAME } from './script.ts';

/** The three channels Kai answers on, one chapter of the story each. */
export const CHAPTERS = [
  { id: 'email', label: 'Email', icon: 'ph--envelope-simple--regular' },
  { id: 'discord', label: 'Discord', icon: 'ph--discord-logo--regular' },
  { id: 'call', label: 'Call', icon: 'ph--phone-call--regular' },
] as const;

export type Chapter = (typeof CHAPTERS)[number]['id'];

/** Where a chapter's one question is: not asked yet, with Kai, or answered. */
type Progress = 'idle' | 'asked' | 'answered';

/** The address the support inbox receives at. */
const SUPPORT_ADDRESS = 'support@dxos.example';

type SupportContextValue = {
  state: DemoState;
  scene: Scene;
  boundaries: readonly Boundary[];
  server: DiscordServer;
  /** Kai's chat for the Discord channel, once the first message made it. */
  discordChat?: Agent.Session;
  email: Progress;
  discord: Progress;
  deliverEmail: () => void;
  sendDiscord: () => void;
};

const SupportContext = createContext<SupportContextValue | undefined>(undefined);

const useSupport = (): SupportContextValue => {
  const context = useContext(SupportContext);
  if (!context) {
    throw new Error('A support cell must be rendered within SupportPanels.');
  }
  return context;
};

/** The script's email, appended to the mailbox's feed under the inbox tag, as a sync delivers one. */
const appendEmail = async ({ space }: Scene, mailbox: Mailbox.Mailbox): Promise<Message.Message> => {
  const feed = await mailbox.feed.load();
  const index = await mailbox.tags.load();
  const threadId = 'thread-support-recovery';
  const message = Message.make({
    created: new Date().toISOString(),
    sender: { role: 'user', ...EMAIL.sender },
    blocks: [{ _tag: 'text', text: EMAIL.body }],
    threadId,
    properties: { subject: EMAIL.subject, threadId, to: SUPPORT_ADDRESS },
  });
  const inbox = await SystemTags.findOrCreateSystemTag(space.db, 'inbox');
  Tagging.setBatch([{ object: message, tagId: Mailbox.tagUri(inbox) }], { index });
  await EffectEx.runAndForwardErrors(Feed.append(feed, [message]).pipe(Effect.provide(Database.layer(space.db))));
  return message;
};

const article = (testId: string) => {
  const Article = ({ object, attendableId }: ModuleContainer.ResolvedCellProps) => (
    <DemoCell testId={testId}>
      <Surface.Surface type={AppSurface.Article} data={{ subject: object, attendableId }} limit={1} />
    </DemoCell>
  );
  Article.displayName = `SupportArticle(${testId})`;
  return Article;
};

// Made once each, so a cell keeps its component, and what is mounted in it, across renders of the layout.
const MailboxArticle = article('support-demo.mailbox');
const DraftArticle = article('support-demo.draft');
const ChatArticle = article('support-demo.chat');
const DocArticle = article('support-demo.doc');

const MeetingArticle = ({ object, attendableId }: ModuleContainer.ResolvedCellProps) => {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useMeetingView(root, 'transcript');
  return (
    <div className='dx-cover' data-testid='product-demo.meeting' ref={setRoot}>
      <Surface.Surface type={AppSurface.Article} data={{ subject: object, attendableId }} limit={1} />
    </div>
  );
};

const SimulatorCell = () => {
  const { state, boundaries } = useSupport();
  return <CallSimulator state={state} boundaries={boundaries} />;
};

/** The email that is about to arrive, and the control that delivers it. */
const EmailCell = () => {
  const { email, deliverEmail } = useSupport();
  return (
    <Panel.Root data-testid='support-demo.email'>
      <Panel.Header>
        <Toolbar.Root>
          <span className='shrink-0 px-2 text-sm font-medium'>Incoming email</span>
          <Button.Root
            variant='primary'
            icon='ph--envelope-simple--fill'
            label={email === 'idle' ? 'Deliver the email' : 'Delivered'}
            disabled={email !== 'idle'}
            data-testid='support-demo.email.deliver'
            onClick={deliverEmail}
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='overflow-y-auto p-3 text-sm'>
        <p className='font-medium'>{EMAIL.subject}</p>
        <p className='text-description'>
          {EMAIL.sender.name} &lt;{EMAIL.sender.email}&gt; to {SUPPORT_ADDRESS}
        </p>
        <p className='mt-2 whitespace-pre-wrap'>{EMAIL.body}</p>
      </Panel.Body>
    </Panel.Root>
  );
};

const DiscordCell = () => {
  const { server, discord, sendDiscord } = useSupport();
  return (
    <DiscordPanel
      server={server}
      draft={discord === 'idle' ? { author: DISCORD_QUESTION.author.name, text: DISCORD_QUESTION.text } : undefined}
      onSend={sendDiscord}
    />
  );
};

/** Stands where a chat will be, until the channel's first message makes it. */
const WaitingCell = () => (
  <div className='dx-cover grid place-items-center p-4 text-center text-sm text-description'>
    {AGENT_NAME} opens a chat for the channel with the first message that names it.
  </div>
);

/** Kai's session for the support inbox, which the routine works in. */
const useEmailSession = ({ space }: Scene) => {
  const sessions: Agent.Session[] = useQuery(space.db, Filter.type(Agent.Session));
  return useMemo(() => sessions.find((session) => session.name === EMAIL_CHAT_NAME), [sessions]);
};

/** The reply the routine drafted: a message of the space, not of the mailbox's feed. */
const useDraft = ({ space }: Scene): Message.Message | undefined => {
  const messages: Message.Message[] = useQuery(space.db, Filter.type(Message.Message));
  return messages.find((message) => String(message.properties?.subject ?? '').startsWith('Re:'));
};

const useDoc = ({ space }: Scene, name: string): Markdown.Document | undefined => {
  const docs: Markdown.Document[] = useQuery(space.db, Filter.type(Markdown.Document));
  return docs.find((doc) => doc.name === name);
};

const SIMULATOR_ID = 'product-demo.simulator';

type ChapterGridProps = { chapter: Chapter; scene: Scene; mailbox?: Mailbox.Mailbox };

/** The chapter's cells: the channel as its people see it on the left, Kai's work in the space on the right. */
const ChapterGrid = ({ chapter, scene, mailbox }: ChapterGridProps) => {
  const emailSession = useEmailSession(scene);
  const { discordChat } = useSupport();
  const draft = useDraft(scene);
  const doc = useDoc(scene, DISCORD_QUESTION.doc);
  const layout = useMemo<ModuleContainer.Layout>(() => {
    switch (chapter) {
      case 'email':
        return [
          [
            ...(mailbox ? [{ object: mailbox, component: MailboxArticle }] : []),
            storyCell(scene, 'support-demo.email', EmailCell),
          ],
          [
            ...(draft ? [{ object: draft, component: DraftArticle }] : []),
            ...(emailSession ? [{ object: emailSession, component: ChatArticle }] : []),
          ],
        ];
      case 'discord':
        return [
          [storyCell(scene, 'support-demo.discord', DiscordCell)],
          [
            ...(doc ? [{ object: doc, component: DocArticle }] : []),
            discordChat
              ? { object: discordChat, component: ChatArticle }
              : storyCell(scene, 'support-demo.waiting', WaitingCell),
          ],
        ];
      case 'call':
        return [
          [{ object: scene.meeting, component: MeetingArticle }, storyCell(scene, SIMULATOR_ID, SimulatorCell)],
          [roomCell(scene)],
          [{ object: scene.session, component: ChatArticle }],
        ];
    }
  }, [chapter, scene, mailbox, draft, doc, emailSession, discordChat]);
  // The call's grid is the middle of the call chapter, and the simulator is a strip under the transcript.
  const tracks = chapter === 'call' ? { columns: '1fr_1fr_1fr', rows: ['1fr_10rem'] } : {};
  return <ModuleContainer.Root layout={layout} spaceId={scene.space.id} {...tracks} />;
};

type HeaderProps = {
  chapter: Chapter;
  onChapter: (chapter: Chapter) => void;
  boundaries: readonly Boundary[];
  documents: number;
};

/** Who answers, on which channel the story is, and what is faked. */
const Header = ({ chapter, onChapter, boundaries, documents }: HeaderProps) => (
  <div className='flex shrink-0 items-center gap-4 border-b border-separator px-3 py-2'>
    <div className='flex items-center gap-2' data-testid='support-demo.agent'>
      <div className='flex size-9 items-center justify-center rounded-full bg-indigo-600 text-white'>
        <Icon.Icon icon='ph--robot--regular' />
      </div>
      <div className='leading-tight'>
        <div className='font-medium'>{AGENT_NAME}</div>
        <div className='text-xs text-description'>
          DXOS support agent{documents > 0 && ` · answers from ${documents} documents of this space`}
        </div>
      </div>
    </div>
    <div className='flex items-center gap-1'>
      {CHAPTERS.map(({ id, label, icon }) => (
        <Button.Root
          key={id}
          variant={id === chapter ? 'primary' : 'ghost'}
          icon={icon}
          label={label}
          data-testid={`support-demo.chapter.${id}`}
          onClick={() => onChapter(id)}
        />
      ))}
    </div>
    <DemoLegend boundaries={boundaries} classNames='ml-auto justify-end' />
  </div>
);

export type SupportPanelsProps = DemoArgs & {
  demo: Demo;
  /** The simulated Discord channel, which the demo's bot service posts to. */
  server: DiscordServer;
  /** What the story tells the scripted model. */
  world: SupportWorld;
};

/**
 * The support story's screen: Kai and its three channels in a header, and under it the chapter in view. Each chapter
 * asks one question on its channel, with a control an autocue flow presses, and shows Kai answering it from a
 * document of the space.
 */
export const SupportPanels = ({ demo, server, world, call, model }: SupportPanelsProps) => {
  const state = useDemo(demo, { call, model });
  const { scene } = state;
  const invoker = Hooks.useCapability(Capabilities.OperationInvoker);
  const runtime = Hooks.useCapability(Capabilities.ProcessManagerRuntime);
  const boundaries = useMemo(() => demoBoundaries(demo, { call, model }), [demo, call, model]);
  const [chapter, setChapter] = useState<Chapter>('email');
  const [emailed, setEmailed] = useState(false);
  const [asked, setAsked] = useState(false);
  const [discordChat, setDiscordChat] = useState<Agent.Session>();

  const mailboxes: Mailbox.Mailbox[] = useQuery(scene?.space.db, Filter.type(Mailbox.Mailbox));
  const mailbox = mailboxes.find(({ name }) => name === MAILBOX_NAME);
  const agents: Agent.Agent[] = useQuery(scene?.space.db, Filter.type(Agent.Agent));
  const agent = agents.find(({ name }) => name === AGENT_NAME);
  const channels: Channel.Channel[] = useQuery(scene?.space.db, Filter.type(Channel.Channel));
  const channel = channels.find(({ backend }) => backend.kind === DiscordChannel.BACKEND_KIND);
  const documents: Markdown.Document[] = useQuery(scene?.space.db, Filter.type(Markdown.Document));
  const drafts: Message.Message[] = useQuery(scene?.space.db, Filter.type(Message.Message));
  const drafted = drafts.some((message) => String(message.properties?.subject ?? '').startsWith('Re:'));
  const posts = useSyncExternalStore(server.subscribe, server.messages);
  const answered = posts.some(({ author, placeholder }) => author.bot === true && !placeholder);

  const deliverEmail = useCallback(() => {
    if (!scene || !mailbox) {
      return;
    }
    setEmailed(true);
    void appendEmail(scene, mailbox)
      .then((message) => {
        world.inbound = Obj.getURI(message);
      })
      .catch((error) => log.error('the email was not delivered', { error }));
  }, [scene, mailbox, world]);

  const sendDiscord = useCallback(() => {
    if (!scene || !agent || !channel) {
      return;
    }
    setAsked(true);
    const message = server.post(DISCORD_QUESTION.author, DISCORD_QUESTION.text);
    server.thinking();
    const run = (effect: Effect.Effect<void, unknown, Agent.Service>) =>
      runtime.runPromise(effect.pipe(Effect.provide(ServiceBroker.provide({}, Agent.Service))));
    void deliverToAgent({
      invoker,
      run,
      onChat: setDiscordChat,
      spaceId: scene.space.id,
      agent,
      channel,
      message,
    }).catch((error) => log.error('the Discord message did not reach the agent', { error }));
  }, [scene, agent, channel, server, invoker, runtime]);

  const email: Progress = drafted ? 'answered' : emailed ? 'asked' : 'idle';
  const discord: Progress = answered ? 'answered' : asked ? 'asked' : 'idle';

  return (
    <div
      className='flex h-dvh w-dvw flex-col'
      data-testid='support-demo'
      data-status={state.status}
      data-chapter={chapter}
      data-email={email}
      data-discord={discord}
    >
      <Header chapter={chapter} onChapter={setChapter} boundaries={boundaries} documents={documents.length} />
      <div className='relative dx-grow'>
        {scene ? (
          <SupportContext.Provider
            value={{ state, scene, boundaries, server, discordChat, email, discord, deliverEmail, sendDiscord }}
          >
            <ChapterGrid chapter={chapter} scene={scene} mailbox={mailbox} />
          </SupportContext.Provider>
        ) : (
          <div className='dx-cover grid place-items-center text-sm text-description'>
            {state.status === 'failed' ? 'The demo failed; see the console.' : 'Setting up the DXOS Support space…'}
          </div>
        )}
      </div>
    </div>
  );
};
