//
// Copyright 2026 DXOS.org
//

import type * as acp from '@agentclientprotocol/sdk';
import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';

import { AiSession, TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Reducer from '@dxos/compute/Reducer';
import * as Trace from '@dxos/compute/Trace';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { type ContentBlock, Message } from '@dxos/types';

import { AgentError } from '../errors.ts';
import * as AcpAgent from './AcpAgent.ts';
import { makeFakeAgent } from './testing/fake-agent.ts';

/** A fresh in-memory "process" of `app`: sessions it hosted before survive, as on an agent's disk. */
const inMemory = (app: acp.AgentApp): acp.Stream => {
  const toAgent = new TransformStream<acp.AnyMessage>();
  const toClient = new TransformStream<acp.AnyMessage>();
  app.connect({ readable: toAgent.readable, writable: toClient.writable });
  return { readable: toClient.readable, writable: toAgent.writable };
};

type Written = { key: string; payload: unknown };

const streamedId = (payload: unknown): string | undefined =>
  typeof payload === 'object' && payload !== null && 'messageId' in payload && typeof payload.messageId === 'string'
    ? payload.messageId
    : undefined;

const streamedText = (payload: unknown): string | undefined =>
  typeof payload === 'object' &&
  payload !== null &&
  'block' in payload &&
  typeof payload.block === 'object' &&
  payload.block !== null &&
  'text' in payload.block &&
  typeof payload.block.text === 'string'
    ? payload.block.text
    : undefined;

const setup = Effect.fn(function* () {
  const feed = yield* Database.add(Feed.make());
  const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed), session: { harness: 'fake' } }));
  const app = makeFakeAgent();
  const sessions = yield* AcpAgent.Sessions.make();
  const options: AcpAgent.AgentOptions = {
    id: 'fake',
    sessions,
    connect: () => Effect.succeed(inMemory(app)),
    workspace: () => Effect.succeed('/work'),
  };
  return { feed, chat, app, sessions, options };
});

/** The conversation as the thread shows it, answers to requests included. */
const transcript = (feed: Feed.Feed) =>
  TrajectoryStore.load(feed, Reducer.thread).pipe(
    Effect.map(({ state }) =>
      state.items
        .filter((item) => item.status !== 'cancelled' && item.status !== 'rewound')
        .map((item) => [item.sender.role, ...item.blocks.map(summarize)]),
    ),
  );

const summarize = (block: ContentBlock.Any): string => {
  switch (block._tag) {
    case 'text':
      return `text:${block.text}`;
    case 'toolCall':
      return `call:${block.operationName}`;
    case 'toolResult':
      return `result:${block.result ?? `error ${block.error}`}`;
    case 'request':
      return `request:${block.title}:${block.resolution?.optionId ?? block.resolution?.outcome ?? 'open'}`;
    default:
      return block._tag;
  }
};

/** The first time the feed's events (on every branch) satisfy `find`, as soon as they do: a live walk, so nothing polls. */
const awaitEvents = <A>(feed: Feed.Feed, find: (events: readonly Trajectory.Event[]) => A | undefined) =>
  Effect.gen(function* () {
    const query = yield* Feed.walk(feed, Filter.type(Trajectory.Event), { branch: 'all' });
    return yield* Effect.callback<A>((resume) => {
      const unsubscribe = query.subscribe(
        (result) => {
          const found = find(result.results);
          if (found !== undefined) {
            resume(Effect.succeed(found));
          }
        },
        { fire: true },
      );
      return Effect.sync(unsubscribe);
    });
  });

/** The first message in the feed that matches, as soon as it lands. */
const awaitMessage = (feed: Feed.Feed, matches: (message: Message.Message) => boolean) =>
  awaitEvents(feed, (events) =>
    events
      .flatMap((event) =>
        event.payload._tag === 'message'
          ? [
              Message.make({
                id: event.id,
                sender: TrajectoryStore.toActor(event.sender),
                blocks: [...event.payload.blocks],
              }),
            ]
          : [],
      )
      .find(matches),
  );

/** A turn takes its prompt in once the agent's session is open: the prompt's consume is in the feed. */
const promptRecorded = (feed: Feed.Feed, text: string) =>
  awaitEvents(feed, (events) => {
    const prompt = events.find(
      (event) =>
        event.payload._tag === 'message' &&
        event.sender.role === 'user' &&
        event.payload.blocks.some((block) => block._tag === 'text' && block.text === text),
    );
    return prompt !== undefined &&
      events.some((event) => event.payload._tag === 'promptConsume' && event.payload.message === prompt.id)
      ? prompt
      : undefined;
  });

const findRequest = (feed: Feed.Feed) =>
  awaitMessage(feed, (message) => message.blocks.some((block) => block._tag === 'request'));

describe('AcpAgent', () => {
  const written: Written[] = [];
  const TestLayer = Layer.mergeAll(
    TestDatabaseLayer({ types: [Feed.Feed, Agent.Session, ...TrajectoryStore.types] }),
    Layer.succeed(Trace.TraceService, { write: (event, payload) => void written.push({ key: event.key, payload }) }),
  );

  it.live('runs a turn into the chat: prompt, tool call, reply, stats', () =>
    Effect.gen(function* () {
      written.length = 0;
      const { feed, chat, options } = yield* setup();
      yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'tool please' });
      expect(yield* transcript(feed)).toEqual([
        ['user', 'text:tool please'],
        ['assistant', 'call:Write note.txt'],
        ['tool', 'result:wrote 1 line'],
        ['assistant', 'text:echo: tool please'],
        ['assistant', 'stats'],
      ]);
      expect(written.filter(({ key }) => key === Trace.RequestPhase.key).map(({ payload }) => payload)).toMatchObject([
        { phase: 'calling-tool', detail: 'Preparing file…' },
        { phase: 'calling-tool', detail: 'Write note.txt' },
      ]);
      expect(AcpAgent.sessionIdOf(chat, 'fake')).toBe('fake-1');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('streams the reply under the id of the message it becomes', () =>
    Effect.gen(function* () {
      written.length = 0;
      const { feed, chat, options } = yield* setup();
      yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'hi' });
      const partials = written.filter(({ key }) => key === Trace.PartialBlock.key);
      expect(partials.map(({ payload }) => streamedText(payload))).toEqual(['echo: ', 'echo: hi']);

      // The thread replaces a streamed message with the stored one by id, so they must agree.
      const messages = yield* TrajectoryStore.messages(feed);
      const reply = messages.find((message) => Message.extractText(message) === 'echo: hi');
      expect(new Set(partials.map(({ payload }) => streamedId(payload)))).toEqual(new Set([reply?.id]));
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('parks a permission request in the chat until someone answers it', () =>
    Effect.gen(function* () {
      const { feed, chat, sessions, options } = yield* setup();
      const turn = yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'permission' }).pipe(Effect.forkChild);

      const message = yield* findRequest(feed);
      const answered = yield* AcpAgent.respond(sessions, {
        chat,
        feed,
        message,
        requestId: 'tool-2',
        optionId: 'allow',
      });
      expect(answered).toBe(true);
      yield* Fiber.join(turn);

      expect(yield* transcript(feed)).toEqual([
        ['user', 'text:permission'],
        ['assistant', 'call:Run pnpm test'],
        ['assistant', 'request:Run pnpm test:allow'],
        ['tool', 'result:allow'],
        ['assistant', 'text:echo: permission'],
        ['assistant', 'stats'],
      ]);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('an interrupted turn cancels in the agent, and the session stays warm', () =>
    Effect.gen(function* () {
      const { feed, chat, sessions, options } = yield* setup();
      const turn = yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'slow' }).pipe(Effect.forkChild);
      yield* promptRecorded(feed, 'slow');
      yield* Fiber.interrupt(turn);
      expect(sessions.has(chat.id)).toBe(true);

      yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'again' });
      const rows = yield* transcript(feed);
      expect(rows.at(-2)).toEqual(['assistant', 'text:echo: again']);
      expect(AcpAgent.sessionIdOf(chat, 'fake')).toBe('fake-1');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('a restarted app reloads the session the chat recorded', () =>
    Effect.gen(function* () {
      const { feed, chat, app, options } = yield* setup();
      yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'first' });

      // A new pool stands in for the app after a restart: nothing is warm, the agent's history remains.
      const restarted = yield* AcpAgent.Sessions.make();
      yield* AcpAgent.runTurn(
        { ...options, sessions: restarted, connect: () => Effect.succeed(inMemory(app)) },
        { chat, feed },
        { prompt: 'second' },
      );
      expect(AcpAgent.sessionIdOf(chat, 'fake')).toBe('fake-1');
      const replies = (yield* transcript(feed)).filter(
        ([role, block]) => role === 'assistant' && typeof block === 'string' && block.startsWith('text:'),
      );
      expect(replies).toEqual([
        ['assistant', 'text:echo: first'],
        ['assistant', 'text:echo: second'],
      ]);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live("opens and reloads every session with the agent's own options", () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const opened: unknown[] = [];
      const app = makeFakeAgent({ opened });
      const meta = { fake: { allowedTools: ['read'] } };
      const withMeta = { ...options, sessionMeta: meta, connect: () => Effect.succeed(inMemory(app)) };
      yield* AcpAgent.runTurn(withMeta, { chat, feed }, { prompt: 'first' });
      yield* AcpAgent.runTurn(
        { ...withMeta, sessions: yield* AcpAgent.Sessions.make() },
        { chat, feed },
        { prompt: 'second' },
      );
      expect(opened).toEqual([meta, meta]);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live("offers the chat's connections, and reloads the session when they change", () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const servers: string[] = [];
      const app = makeFakeAgent({ servers });
      const offers: string[][] = [];
      const withConnections: AcpAgent.AgentOptions = {
        ...options,
        connect: () => Effect.succeed(inMemory(app)),
        connections: (_, connections) =>
          Effect.sync(() => {
            offers.push(connections.map(({ apiKey }) => apiKey ?? 'none'));
            return connections.map(({ url }) => ({ type: 'http', name: new URL(url).hostname, url, headers: [] }));
          }),
      };
      const linear = { url: 'https://linear.example.com/mcp', protocol: 'http' as const, apiKey: 'key-1' };
      const github = { url: 'https://github.example.com/mcp', protocol: 'http' as const };
      const turn = (prompt: string, connections: AcpAgent.McpConnection[]) =>
        AcpAgent.runTurn(withConnections, { chat, feed }, { prompt, mcpServers: Effect.succeed(connections) });

      yield* turn('first', [linear]);
      // A refreshed credential is offered again, but the session the agent has stays open.
      yield* turn('second', [{ ...linear, apiKey: 'key-2' }]);
      yield* turn('third', [linear, github]);

      expect(servers).toEqual(['new: linear.example.com', 'load: linear.example.com, github.example.com']);
      expect(offers).toEqual([['key-1'], ['key-2'], ['key-1', 'none']]);
      expect(AcpAgent.sessionIdOf(chat, 'fake')).toBe('fake-1');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('reopens the session when the chat works in another folder', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const folders: string[] = [];
      const app = makeFakeAgent({ folders });
      const turn = (prompt: string, cwd: string) =>
        AcpAgent.runTurn(
          { ...options, connect: () => Effect.succeed(inMemory(app)), workspace: () => Effect.succeed(cwd) },
          { chat, feed },
          { prompt },
        );
      yield* turn('first', '/work');
      yield* turn('second', '/work');
      yield* turn('third', '/moved');
      expect(folders).toEqual(['/work', '/moved']);
      expect(AcpAgent.sessionIdOf(chat, 'fake')).toBe('fake-1');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('a device without a folder for the chat does not claim it', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const here = { ...options, device: () => 'here' };
      const refused = { ...here, workspace: () => Effect.fail(new AgentError({ message: 'elsewhere' })) };
      const exit = yield* Effect.exit(AcpAgent.runTurn(refused, { chat, feed }, { prompt: 'first' }));
      expect(exit._tag).toBe('Failure');
      expect(chat.session?.host).toBeUndefined();

      yield* AcpAgent.runTurn(here, { chat, feed }, { prompt: 'second' });
      expect(chat.session?.host).toBe('here');
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('keeps the live session when its connections cannot be read', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const servers: string[] = [];
      const app = makeFakeAgent({ servers });
      let offers = 0;
      const withConnections: AcpAgent.AgentOptions = {
        ...options,
        connect: () => Effect.succeed(inMemory(app)),
        connections: (_, connections) =>
          Effect.sync(() => {
            offers++;
            return connections.map(({ url }) => ({ type: 'http', name: new URL(url).hostname, url, headers: [] }));
          }),
      };
      const linear = { url: 'https://linear.example.com/mcp', protocol: 'http' as const };

      yield* AcpAgent.runTurn(
        withConnections,
        { chat, feed },
        { prompt: 'first', mcpServers: Effect.succeed([linear]) },
      );
      yield* AcpAgent.runTurn(
        withConnections,
        { chat, feed },
        { prompt: 'second', mcpServers: Effect.fail(new AiSession.McpServersUnavailable({ message: 'timed out' })) },
      );

      expect(servers).toEqual(['new: linear.example.com']);
      expect(offers).toBe(1);
      expect((yield* transcript(feed)).at(-2)).toEqual(['assistant', 'text:echo: second']);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('reopens the session when a server it was opened without can now be offered', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const servers: string[] = [];
      const app = makeFakeAgent({ servers });
      // The first offer fails to serve the proxy, as when the helper's relay is briefly down.
      let served = false;
      const withConnections: AcpAgent.AgentOptions = {
        ...options,
        connect: () => Effect.succeed(inMemory(app)),
        connections: (_, connections) =>
          Effect.sync(() => {
            const offered = served
              ? connections.map(({ url, name }) => ({ type: 'http' as const, name: name ?? url, url, headers: [] }))
              : [];
            served = true;
            return offered;
          }),
      };
      const linear = {
        url: 'https://linear.example.com/mcp',
        protocol: 'http' as const,
        name: 'linear',
        apiKey: 'key',
      };
      const turn = (prompt: string) =>
        AcpAgent.runTurn(withConnections, { chat, feed }, { prompt, mcpServers: Effect.succeed([linear]) });

      yield* turn('first');
      yield* turn('second');
      yield* turn('third');

      expect(servers).toEqual(['new: ', 'load: linear']);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('offers proxied connections with the token the session started with', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const tokens: (string | undefined)[] = [];
      const withConnections = (token: string | undefined): AcpAgent.AgentOptions => ({
        ...options,
        sessions: options.sessions,
        tools: () => Effect.succeed(token === undefined ? undefined : { servers: [], token }),
        connections: (_, __, sessionToken) =>
          Effect.sync(() => {
            tokens.push(sessionToken);
            return [];
          }),
      });

      yield* AcpAgent.runTurn(withConnections('t1'), { chat, feed }, { prompt: 'first' });
      yield* AcpAgent.runTurn(withConnections('t2'), { chat, feed }, { prompt: 'second' });
      const fresh = { ...withConnections(undefined), sessions: yield* AcpAgent.Sessions.make() };
      yield* AcpAgent.runTurn(fresh, { chat, feed }, { prompt: 'third' });

      // The second turn reuses the first session, so its proxies keep that session's token.
      expect(tokens).toEqual(['t1', 't1', undefined]);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('starts over when the agent no longer has the session the chat recorded', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      Obj.update(chat, (chat) => {
        Obj.getMeta(chat).keys.push({ source: AcpAgent.sessionKeySource('fake'), id: 'removed' });
      });

      yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'hello' });
      expect(AcpAgent.sessionIdOf(chat, 'fake')).toBe('fake-1');
      expect((yield* transcript(feed)).at(-2)).toEqual(['assistant', 'text:echo: hello']);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('a turn that fails cancels the requests it left open', () =>
    Effect.gen(function* () {
      const { feed, chat, options } = yield* setup();
      const exit = yield* AcpAgent.runTurn(options, { chat, feed }, { prompt: 'crash' }).pipe(Effect.exit);
      expect(exit._tag).toBe('Failure');
      expect(yield* transcript(feed)).toContainEqual(['assistant', 'request:Delete everything:cancelled']);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('an answer nobody is waiting for records the request as cancelled', () =>
    Effect.gen(function* () {
      const { feed, chat, sessions } = yield* setup();
      // As after a restart: the request is in the chat, but no agent holds it any more.
      const message = Message.make({
        sender: 'assistant',
        blocks: [
          {
            _tag: 'request',
            requestId: 'tool-9',
            title: 'Run make',
            options: [{ id: 'allow', label: 'Yes', kind: 'allow_once' }],
          },
        ],
      });
      yield* TrajectoryStore.appendMessages(feed, [message]);

      const answered = yield* AcpAgent.respond(sessions, {
        chat,
        feed,
        message,
        requestId: 'tool-9',
        optionId: 'allow',
      });
      expect(answered).toBe(false);
      expect(yield* transcript(feed)).toEqual([['assistant', 'request:Run make:cancelled']]);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );
});
