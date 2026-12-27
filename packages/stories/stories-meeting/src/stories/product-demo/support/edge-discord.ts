//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { log } from '@dxos/log';

import { BOT_AUTHOR, type DiscordFeed, type DiscordMessage } from './discord.ts';
import { DISCORD, DISCORD_AUTHORS, type DiscordAuthor } from './script.ts';

//
// Discord over a local EDGE: the real discord-service and agent runtime, hosted by edge's test harness, with edge's
// `FakeDiscord` standing in for Discord itself. The page reaches the fake through the harness's control surface
// (`.agents/projects/support-agent-demo/local-edge/`): it posts a person's message there and reads the channel back.
// The hand-off to Kai's chat, the turn, and the reply through plugin-discord all run on EDGE.
//

/** Where the local stack's control surface listens unless the story's `control` arg names another. */
export const DEFAULT_CONTROL_URL = 'http://127.0.0.1:8911';

/** How often the channel is read back. */
const POLL_INTERVAL = 500;

/** How long the bind waits for EDGE to hold the space's channel objects. */
const BIND_TIMEOUT = 60_000;
const BIND_RETRY = 1_000;

const EdgeStatus = Schema.Struct({
  /** The EDGE gateway, as HTTP and as the WebSocket origin a client's config takes. */
  edge: Schema.String,
  edgeWs: Schema.String,
  /** What answers for Kai on EDGE: `scripted`, or a live model. */
  model: Schema.String,
});

/** What the local stack reports of itself (`GET /status`). */
export type EdgeStatus = Schema.Schema.Type<typeof EdgeStatus>;

const Timeline = Schema.Struct({
  messages: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      channelId: Schema.String,
      parentChannelId: Schema.optional(Schema.String),
      author: Schema.Struct({ id: Schema.String, name: Schema.String, bot: Schema.optional(Schema.Boolean) }),
      text: Schema.String,
      placeholder: Schema.optional(Schema.Boolean),
      reactions: Schema.optional(Schema.Array(Schema.String)),
    }),
  ),
});

type TimelineMessage = Schema.Schema.Type<typeof Timeline>['messages'][number];

const decodeStatus = Schema.decodeUnknownSync(EdgeStatus);
const decodeTimeline = Schema.decodeUnknownSync(Timeline);

const sleep = (millis: number) => new Promise((resolve) => setTimeout(resolve, millis));

const AUTHORS: readonly DiscordAuthor[] = Object.values(DISCORD_AUTHORS);

/** A message of the fake as the panel draws one: a thread's message hangs off the message that started the thread. */
const toMessage = ({ id, channelId, parentChannelId, author, text, placeholder, reactions }: TimelineMessage) => {
  const known = AUTHORS.find((candidate) => candidate.id === author.id);
  const message: DiscordMessage = {
    // The fake numbers a bot's posts per thread, so an id is unique only with its channel.
    id: `${channelId}/${id}`,
    author: author.bot ? BOT_AUTHOR : (known ?? { ...author, hue: 'bg-slate-600' }),
    text,
    // A thread takes the id of the message it was started from.
    ...(parentChannelId ? { replyTo: `${parentChannelId}/${channelId}` } : {}),
    ...(placeholder ? { placeholder } : {}),
    ...(reactions ? { reactions } : {}),
  };
  return message;
};

export type BindProps = {
  /** The space that holds Kai and the channel. */
  readonly spaceId: string;
  /** The channel's Discord config (`DiscordChannel`), and the agent's `Channel`, as space-qualified EIDs. */
  readonly binding: string;
  readonly channel: string;
};

export type EdgeDiscord = DiscordFeed & {
  /** The stack's control surface. */
  readonly control: string;
  /** The stack's report, once {@link EdgeDiscord.load} read it. */
  readonly status: () => EdgeStatus | undefined;
  /** Reads the stack's report; rejects when the stack is not up. */
  readonly load: () => Promise<EdgeStatus>;
  /** Routes the Discord channel to the space's agent on EDGE, and empties the fake channel of an earlier page's messages. */
  readonly bind: (props: BindProps) => Promise<void>;
  /**
   * A person posts in the channel. `addressed` names the bot, which starts Kai's turn; `reply` is what a scripted EDGE
   * model answers with, and a live one ignores.
   */
  readonly send: (
    author: DiscordAuthor,
    text: string,
    options?: { addressed?: boolean; reply?: string },
  ) => Promise<void>;
};

/** The Discord channel of the local stack at `control`. */
export const makeEdgeDiscord = (control: string = DEFAULT_CONTROL_URL): EdgeDiscord => {
  let status: EdgeStatus | undefined;
  let messages: readonly DiscordMessage[] = [];
  let serialized = '[]';
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();

  const request = async (path: string, init?: RequestInit): Promise<unknown> => {
    const response = await fetch(new URL(path, control), init);
    if (!response.ok) {
      throw new Error(`${init?.method ?? 'GET'} ${path} answered ${response.status}: ${await response.text()}`);
    }
    return response.json();
  };

  const post = (path: string, body: unknown) =>
    request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const poll = async () => {
    const next = decodeTimeline(await request('/messages')).messages.map(toMessage);
    const encoded = JSON.stringify(next);
    // The store's snapshot must keep its identity while nothing changed.
    if (encoded !== serialized) {
      serialized = encoded;
      messages = next;
      listeners.forEach((listener) => listener());
    }
  };

  const load = async () => {
    status = decodeStatus(await request('/status'));
    return status;
  };

  return {
    control,
    status: () => status,
    load,
    messages: () => messages,
    subscribe: (listener) => {
      listeners.add(listener);
      // Polled only while a panel shows the channel.
      timer ??= setInterval(() => void poll().catch((error) => log.catch(error)), POLL_INTERVAL);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
    bind: async ({ spaceId, binding, channel }) => {
      const { edge } = status ?? (await load());
      const url = new URL(`/discord/bots/${DISCORD.applicationId}/bindings/${DISCORD.channelId}`, edge);
      const deadline = Date.now() + BIND_TIMEOUT;
      let refusal = '';
      // EDGE reads the agent from the space's objects, which reach it a moment after the page wrote them.
      while (Date.now() < deadline) {
        const response = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spaceId, guildId: DISCORD.guildId, binding, channel }),
        });
        if (response.ok) {
          await post('/reset', {});
          return;
        }
        refusal = `${response.status}: ${await response.text()}`;
        await sleep(BIND_RETRY);
      }
      throw new Error(`EDGE did not bind the Discord channel: ${refusal}`);
    },
    send: async (author, text, { addressed = true, reply } = {}) => {
      await post('/messages', {
        text,
        addressed,
        guildId: DISCORD.guildId,
        author: { id: author.id, username: author.name, global_name: author.name },
        ...(reply ? { reply } : {}),
      });
      await poll();
    },
  };
};
