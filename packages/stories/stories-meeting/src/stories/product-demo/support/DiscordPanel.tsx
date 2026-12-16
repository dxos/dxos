//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useRef, useSyncExternalStore } from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import { mx } from '@dxos/ui-theme';

import { type DiscordFeed, type DiscordMessage } from './discord.ts';
import { DISCORD } from './script.ts';

//
// The simulated channel, drawn the way Discord draws one, so the viewer reads it as the community's side of the
// conversation rather than as a Composer surface. Its colours are Discord's dark theme, not the app's tokens.
//

/** The other servers on the rail, as the initials and colours of their icons. */
const SERVERS = [
  { name: 'Local-first', label: 'LF', hue: 'bg-[#3ba55d]' },
  { name: 'Effect', label: 'Ef', hue: 'bg-[#1e1f22]' },
  { name: 'Automerge', label: 'Am', hue: 'bg-[#f0b232]' },
] as const;

const CHANNELS = [
  { category: 'Information', channels: ['welcome', 'announcements'] },
  { category: 'Community', channels: ['general', DISCORD.channel, 'plugins', 'showcase'] },
] as const;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => word[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

const ServerRail = () => (
  <div className='flex w-[72px] shrink-0 flex-col items-center gap-2 bg-[#1e1f22] py-3'>
    <div className='flex size-12 items-center justify-center rounded-2xl bg-[#313338] text-[#dbdee1]'>
      <Icon.Icon icon='ph--chat-circle-dots--fill' size='lg' />
    </div>
    <div className='h-0.5 w-8 rounded-full bg-[#35363c]' />
    <div className='relative flex w-full justify-center'>
      <div className='absolute left-0 top-1 h-10 w-1 rounded-r-full bg-white' />
      <div className='flex size-12 items-center justify-center rounded-2xl bg-[#5865f2] text-sm font-semibold text-white'>
        {initials(DISCORD.guild)}
      </div>
    </div>
    {SERVERS.map((server) => (
      <div
        key={server.name}
        title={server.name}
        className={mx(
          'flex size-12 items-center justify-center rounded-full text-sm font-medium text-white',
          server.hue,
        )}
      >
        {server.label}
      </div>
    ))}
  </div>
);

const ChannelList = () => (
  <div className='hidden w-56 shrink-0 flex-col bg-[#2b2d31] @2xl:flex'>
    <div className='flex h-12 shrink-0 items-center justify-between border-b border-[#1f2023] px-4 shadow-sm'>
      <span className='truncate font-semibold text-[#f2f3f5]'>{DISCORD.guild}</span>
      <Icon.Icon icon='ph--caret-down--bold' size='sm' classNames='text-[#b5bac1]' />
    </div>
    <div className='dx-grow overflow-y-auto px-2 py-3'>
      {CHANNELS.map(({ category, channels }) => (
        <div key={category} className='mb-4'>
          <div className='mb-1 flex items-center gap-1 px-1 text-xs font-semibold uppercase tracking-wide text-[#949ba4]'>
            <Icon.Icon icon='ph--caret-down--bold' size='xs' />
            {category}
          </div>
          {channels.map((channel) => (
            <div
              key={channel}
              className={mx(
                'flex items-center gap-1.5 rounded px-2 py-1.5',
                channel === DISCORD.channel ? 'bg-[#404249] font-medium text-white' : 'text-[#949ba4]',
              )}
            >
              <Icon.Icon icon='ph--hash--bold' size='md' classNames='shrink-0 text-[#80848e]' />
              <span className='truncate'>{channel}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
    <div className='flex h-[52px] shrink-0 items-center gap-2 bg-[#232428] px-2'>
      <div className='relative'>
        <div className='flex size-8 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white'>
          M
        </div>
        <div className='absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-[3px] border-[#232428] bg-[#23a55a]' />
      </div>
      <div className='min-w-0 grow leading-tight'>
        <div className='truncate text-sm font-semibold text-[#f2f3f5]'>mira.k</div>
        <div className='truncate text-xs text-[#b5bac1]'>Online</div>
      </div>
      <Icon.Icon icon='ph--microphone--fill' size='md' classNames='text-[#b5bac1]' />
      <Icon.Icon icon='ph--headphones--fill' size='md' classNames='text-[#b5bac1]' />
      <Icon.Icon icon='ph--gear--fill' size='md' classNames='text-[#b5bac1]' />
    </div>
  </div>
);

const Avatar = ({ author, small }: Pick<DiscordMessage, 'author'> & { small?: boolean }) => (
  <div
    className={mx(
      'flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
      small ? 'size-4 text-[9px]' : 'size-10 text-sm',
      author.hue,
    )}
  >
    {author.name.slice(0, 1).toUpperCase()}
  </div>
);

const AppBadge = () => (
  <span className='flex items-center gap-0.5 rounded bg-[#5865f2] px-1 text-[10px] font-semibold leading-[15px] text-white'>
    <Icon.Icon icon='ph--check--bold' size='xs' />
    APP
  </span>
);

const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

type MessageRowProps = { message: DiscordMessage; repliedTo?: DiscordMessage; at: Date };

const MessageRow = ({ message, repliedTo, at }: MessageRowProps) => (
  <div
    className='mt-4 flex flex-col px-4 py-0.5 hover:bg-[#2e3035]'
    data-testid='support-demo.discord.message'
    data-author={message.author.name}
    data-bot={message.author.bot === true}
    data-placeholder={message.placeholder === true}
  >
    {repliedTo && (
      <div className='mb-1 flex items-center gap-1 text-sm text-[#b5bac1]'>
        {/* The spine from the avatar up to the quoted message. */}
        <div className='ml-5 mr-1 mt-2 h-3 w-8 shrink-0 rounded-tl-md border-l-2 border-t-2 border-[#4e5058]' />
        <Avatar author={repliedTo.author} small />
        <span className='shrink-0 font-medium text-[#f2f3f5] opacity-80'>@{repliedTo.author.name}</span>
        <span className='truncate'>{repliedTo.text}</span>
      </div>
    )}
    <div className='flex gap-4'>
      <Avatar author={message.author} />
      <div className='min-w-0'>
        <div className='flex items-center gap-1.5'>
          <span className={mx('font-medium', message.author.bot ? 'text-[#949cf7]' : 'text-[#f2f3f5]')}>
            {message.author.name}
          </span>
          {message.author.bot && <AppBadge />}
          <span className='ml-1 text-xs text-[#949ba4]'>Today at {time.format(at)}</span>
        </div>
        <p
          className={mx(
            'whitespace-pre-wrap text-[15px] leading-[1.375rem] text-[#dbdee1]',
            message.placeholder && 'italic text-[#949ba4]',
          )}
        >
          {message.text}
        </p>
        {message.reactions && message.reactions.length > 0 && (
          <div className='mt-1 flex gap-1'>
            {message.reactions.map((emoji, index) => (
              <span key={index} className='rounded-lg border border-[#5865f2] bg-[#373a53] px-1.5 py-0.5 text-sm'>
                {emoji} <span className='text-xs font-semibold text-[#dee0fc]'>1</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  </div>
);

const HEADER_ICONS = ['ph--chats--fill', 'ph--bell--fill', 'ph--push-pin--fill', 'ph--users--fill'] as const;

export type DiscordPanelProps = {
  /** The channel's messages: the simulated server's, or the ones read back from a local EDGE's fake Discord. */
  server: DiscordFeed;
  /** What the composer holds: the next message of the script, or nothing once it is sent. */
  draft?: { readonly author: string; readonly text: string };
  /** Whether a message sent now is delivered; the composer waits while it is not. */
  ready?: boolean;
  onSend?: () => void;
};

/** One channel of the Discord server, with a composer that sends the script's next message. */
export const DiscordPanel = ({ server, draft, ready = true, onSend }: DiscordPanelProps) => {
  const messages = useSyncExternalStore(server.subscribe, server.messages);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages]);
  // A message carries no time of its own, so it shows when this page first drew it.
  const seen = useRef(new Map<string, Date>());
  const seenAt = (id: string) => {
    const known = seen.current.get(id);
    if (known) {
      return known;
    }
    const now = new Date();
    seen.current.set(id, now);
    return now;
  };
  const canSend = Boolean(draft) && ready;

  return (
    <div
      className='dx-cover @container flex bg-[#313338] font-[gg_sans,"Noto_Sans",Helvetica,Arial,sans-serif] text-sm'
      data-testid='support-demo.discord'
    >
      <ServerRail />
      <ChannelList />
      <div className='flex min-w-0 grow flex-col'>
        <div className='flex h-12 shrink-0 items-center gap-2 border-b border-[#26272b] px-4 shadow-sm'>
          <Icon.Icon icon='ph--hash--bold' size='lg' classNames='shrink-0 text-[#80848e]' />
          <span className='font-semibold text-[#f2f3f5]'>{DISCORD.channel}</span>
          <div className='mx-2 h-6 w-px bg-[#3f4147]' />
          <span className='min-w-0 grow truncate text-sm text-[#b5bac1]'>Questions about DXOS and Composer</span>
          {HEADER_ICONS.map((icon) => (
            <Icon.Icon key={icon} icon={icon} size='lg' classNames='shrink-0 text-[#b5bac1]' />
          ))}
          <div className='hidden w-36 items-center justify-between rounded bg-[#1e1f22] px-2 py-1 text-xs text-[#949ba4] @3xl:flex'>
            Search
            <Icon.Icon icon='ph--magnifying-glass--bold' size='sm' />
          </div>
        </div>
        <div className='dx-grow overflow-y-auto pb-6'>
          <div className='mx-4 mt-4 flex items-center gap-2 text-xs font-semibold text-[#949ba4]'>
            <div className='h-px grow bg-[#3f4147]' />
            Today
            <div className='h-px grow bg-[#3f4147]' />
          </div>
          {messages.map((message) => (
            <MessageRow
              key={message.id}
              message={message}
              repliedTo={messages.find(({ id }) => id === message.replyTo)}
              at={seenAt(message.id)}
            />
          ))}
          <div ref={end} />
        </div>
        <div className='shrink-0 px-4 pb-6'>
          <div className='flex items-center gap-3 rounded-lg bg-[#383a40] px-4 py-2.5'>
            <Icon.Icon icon='ph--plus-circle--fill' size='lg' classNames='shrink-0 text-[#b5bac1]' />
            <div
              className='min-w-0 grow truncate text-[15px] text-[#dbdee1]'
              data-testid='support-demo.discord.composer'
            >
              {draft ? draft.text : <span className='text-[#6d6f78]'>Message #{DISCORD.channel}</span>}
            </div>
            <Icon.Icon icon='ph--gift--fill' size='lg' classNames='shrink-0 text-[#b5bac1]' />
            <Icon.Icon icon='ph--smiley--fill' size='lg' classNames='shrink-0 text-[#b5bac1]' />
            <button
              type='button'
              className={mx(
                'flex size-8 shrink-0 items-center justify-center rounded',
                canSend ? 'bg-[#5865f2] text-white hover:bg-[#4752c4]' : 'text-[#4e5058]',
              )}
              aria-label={draft ? `Send as ${draft.author}` : 'Sent'}
              disabled={!canSend}
              data-testid='support-demo.discord.send'
              onClick={onSend}
            >
              <Icon.Icon icon='ph--paper-plane-right--fill' size='md' />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
