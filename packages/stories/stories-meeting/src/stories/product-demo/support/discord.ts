//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Agent from '@dxos/compute/Agent';
import * as Service from '@dxos/compute/Service';
import { Obj, Ref } from '@dxos/echo';
import { type SpaceId } from '@dxos/keys';
import * as AgentOperation from '@dxos/plugin-agent/AgentOperation';
import * as DiscordBot from '@dxos/plugin-discord/DiscordBot';
import { type Channel, ContentBlock } from '@dxos/types';

import { AGENT_NAME } from '../script.ts';
import { DISCORD, type DiscordAuthor } from './script.ts';

//
// Discord, simulated at the boundary the app reaches it through: EDGE's bot host. In production the host holds the
// bot's gateway connection: it hands a message that addresses the agent to the agent's chat for the channel, and posts
// what the agent's Discord tools send (`DiscordBot.DiscordBotService`). Here both halves are in the page, over a
// channel that is a list in memory. The agent's chat, its turn, and plugin-discord's reply operation are the app's own.
//

/** A message in the simulated channel. */
export type DiscordMessage = {
  readonly id: string;
  readonly author: DiscordAuthor & { readonly bot?: boolean };
  readonly text: string;
  /** The message this one replies to. */
  readonly replyTo?: string;
  /** The bot host's `thinking...` note, which the agent's first post replaces. */
  readonly placeholder?: boolean;
  readonly reactions?: readonly string[];
};

export const BOT_AUTHOR = { id: DISCORD.botUserId, name: AGENT_NAME, hue: 'bg-indigo-600', bot: true } as const;

/** The placeholder EDGE's bot host posts while the agent's turn runs. */
const THINKING = 'thinking...';

/** Snowflakes in posting order, above the ids the script names. */
const FIRST_MESSAGE_ID = 1_300_000_000_000_001_000n;

export type DiscordServer = {
  /** The channel's messages, oldest first; a new array on every change. */
  readonly messages: () => readonly DiscordMessage[];
  readonly subscribe: (listener: () => void) => () => void;
  /** A person posts in the channel. */
  readonly post: (author: DiscordAuthor, text: string) => DiscordMessage;
  /** The bot host notes that the agent is working. */
  readonly thinking: () => void;
  /** The bot's side, as the agent's Discord operations reach it. */
  readonly bot: DiscordBot.Service;
};

/** A channel as a panel reads it, whichever Discord stands behind it. */
export type DiscordFeed = Pick<DiscordServer, 'messages' | 'subscribe'>;

/** A Discord channel in memory, with the bot host's outbound half over it. */
export const makeDiscordServer = (): DiscordServer => {
  let messages: readonly DiscordMessage[] = [];
  let next = FIRST_MESSAGE_ID;
  const listeners = new Set<() => void>();
  const set = (update: readonly DiscordMessage[]) => {
    messages = update;
    listeners.forEach((listener) => listener());
  };
  const append = (message: Omit<DiscordMessage, 'id'>): DiscordMessage => {
    const added = { ...message, id: String(next++) };
    set([...messages, added]);
    return added;
  };

  const act = (_bot: DiscordBot.Bot, action: DiscordBot.Action): DiscordBot.ActionResult => {
    switch (action.kind) {
      case 'post': {
        const placeholder = messages.find((message) => message.placeholder);
        if (placeholder) {
          // As on EDGE: the answer lands where `thinking...` showed.
          set(
            messages.map((message) =>
              message === placeholder ? { ...message, text: action.text, placeholder: false } : message,
            ),
          );
          return { channelId: action.channelId, messageId: placeholder.id };
        }
        const posted = append({ author: BOT_AUTHOR, text: action.text, replyTo: action.replyTo });
        return { channelId: action.channelId, messageId: posted.id };
      }
      case 'react': {
        set(
          messages.map((message) =>
            message.id === action.messageId
              ? { ...message, reactions: [...(message.reactions ?? []), action.emoji] }
              : message,
          ),
        );
        return { channelId: action.channelId };
      }
      case 'dm': {
        // The story shows one channel; a direct message has nowhere to show.
        return { channelId: `dm-${action.userId}` };
      }
    }
  };

  return {
    messages: () => messages,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    post: (author, text) => append({ author, text }),
    thinking: () => {
      const asked = messages.at(-1);
      append({ author: BOT_AUTHOR, text: THINKING, placeholder: true, replyTo: asked?.id });
    },
    bot: {
      act: (bot, action) => Effect.sync(() => act(bot, action)),
      findMembers: (_bot, query) =>
        Effect.sync(() => {
          const members = new Map(messages.map(({ author }) => [author.id, author]));
          return [...members.values()]
            .filter(({ name }) => name.toLowerCase().startsWith(query.toLowerCase()))
            .map(({ id, name }) => ({ userId: id, username: name }));
        }),
    },
  };
};

/**
 * The service boundary of the simulated Discord: process-scoped, so it outranks plugin-discord's application-wide
 * provider, which reaches the bot host on EDGE.
 */
export const discordBotProvider = (server: DiscordServer) =>
  Capability.contribute(
    Capabilities.ServiceProvider,
    Service.provide(DiscordBot.DiscordBotService, {
      lifecycle: 'process',
      make: () => Layer.succeed(DiscordBot.DiscordBotService, server.bot),
    }),
  );

/**
 * The header EDGE's bot host puts on a message it hands the agent (`promptHeader` in edge's discord-service), which
 * names where to reply and the message answered.
 */
export const promptHeader = (message: DiscordMessage, agent: Agent.Agent): string =>
  `[${[
    `discord #${DISCORD.channel}`,
    `you are agent ${Obj.getURI(agent)}`,
    `channel ${DISCORD.channelId}`,
    `message ${message.id}`,
    `from @${message.author.name} (${message.author.id})`,
    'addressed: named',
  ].join('; ')}]`;

export type DeliverProps = {
  readonly invoker: Capabilities.OperationInvoker;
  /** Called with the agent's chat for the channel once it runs in the page, before the message is submitted. */
  readonly onChat?: (chat: Agent.Session) => void;
  /** Runs an effect against the app's agent service, as a process of the app does. */
  readonly run: (effect: Effect.Effect<void, unknown, Agent.Service>) => Promise<void>;
  readonly spaceId: SpaceId;
  readonly agent: Agent.Agent;
  readonly channel: Channel.Channel;
  readonly message: DiscordMessage;
};

/**
 * The bot host's inbound half: finds or makes the agent's chat for the channel (plugin-agent's `EnsureChannelChat`,
 * which EDGE calls too) and submits the message to it under the host's header. Returns the chat.
 */
export const deliverToAgent = async ({
  invoker,
  run,
  onChat,
  spaceId,
  agent,
  channel,
  message,
}: DeliverProps): Promise<Agent.Session> => {
  const ensured = await invoker.invokePromise(
    AgentOperation.EnsureChannelChat,
    { agent: Ref.make(agent), channel: Ref.make(channel), title: `Discord #${DISCORD.channel}` },
    { spaceId },
  );
  if (ensured.error || !ensured.data) {
    throw ensured.error ?? new Error('The channel chat was not made.');
  }
  const chat = await ensured.data.chat.load();
  if (chat.remote !== false) {
    // EDGE runs an agent's chats unless told otherwise, and this story's bot host is the page.
    Obj.update(chat, (chat) => {
      chat.remote = false;
    });
  }
  onChat?.(chat);
  // The header and the message as separate blocks, the header marked as the host's, as EDGE submits them.
  await run(
    Effect.gen(function* () {
      const service = yield* Agent.Service;
      yield* service.open(chat);
      yield* service.submitPrompt(
        chat,
        [
          ContentBlock.Text.make({ text: promptHeader(message, agent), disposition: 'synthetic' }),
          ContentBlock.Text.make({ text: message.text }),
        ],
        { sender: { name: message.author.name } },
      );
    }),
  );
  return chat;
};
