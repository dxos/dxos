//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useRef, useSyncExternalStore } from 'react';

import * as Button from '@dxos/react-ui/Button';
import { mx } from '@dxos/ui-theme';

import { type DiscordFeed, type DiscordMessage } from './discord.ts';
import { DISCORD } from './script.ts';

//
// The simulated channel, drawn the way Discord draws one, so the viewer reads it as the community's side of the
// conversation rather than as a Composer surface. Its colours are Discord's dark theme, not the app's tokens.
//

const Avatar = ({ author }: Pick<DiscordMessage, 'author'>) => (
  <div
    className={mx(
      'flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white',
      author.hue,
    )}
  >
    {author.name.slice(0, 1).toUpperCase()}
  </div>
);

type MessageRowProps = { message: DiscordMessage; repliedTo?: DiscordMessage };

const MessageRow = ({ message, repliedTo }: MessageRowProps) => (
  <div
    className='flex flex-col gap-1 px-4 py-1.5 hover:bg-[#2e3035]'
    data-testid='support-demo.discord.message'
    data-author={message.author.name}
    data-bot={message.author.bot === true}
    data-placeholder={message.placeholder === true}
  >
    {repliedTo && (
      <div className='ml-14 truncate text-xs text-[#b5bac1]'>
        <span className='font-medium text-[#dbdee1]'>@{repliedTo.author.name}</span> {repliedTo.text}
      </div>
    )}
    <div className='flex gap-4'>
      <Avatar author={message.author} />
      <div className='min-w-0'>
        <div className='flex items-center gap-2'>
          <span className='font-medium text-[#f2f3f5]'>{message.author.name}</span>
          {message.author.bot && (
            <span className='rounded-sm bg-[#5865f2] px-1 text-[10px] font-semibold text-white'>APP</span>
          )}
        </div>
        <p className={mx('whitespace-pre-wrap text-[#dbdee1]', message.placeholder && 'italic text-[#949ba4]')}>
          {message.text}
        </p>
        {message.reactions && message.reactions.length > 0 && (
          <div className='mt-1 flex gap-1'>
            {message.reactions.map((emoji, index) => (
              <span key={index} className='rounded-md bg-[#2b2d31] px-1.5 py-0.5 text-sm'>
                {emoji}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  </div>
);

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

  return (
    <div className='dx-cover flex flex-col bg-[#313338] text-sm' data-testid='support-demo.discord'>
      <div className='flex shrink-0 items-center gap-2 border-b border-[#26272b] px-4 py-3'>
        <span className='text-lg text-[#80848e]'>#</span>
        <span className='font-semibold text-[#f2f3f5]'>{DISCORD.channel}</span>
        <span className='text-xs text-[#949ba4]'>{DISCORD.guild}</span>
      </div>
      <div className='dx-grow overflow-y-auto py-3'>
        {messages.map((message) => (
          <MessageRow
            key={message.id}
            message={message}
            repliedTo={messages.find(({ id }) => id === message.replyTo)}
          />
        ))}
        <div ref={end} />
      </div>
      <div className='flex shrink-0 items-center gap-2 p-4 pt-0'>
        <div
          className='min-w-0 grow truncate rounded-lg bg-[#383a40] px-4 py-2.5 text-[#dbdee1]'
          data-testid='support-demo.discord.composer'
        >
          {draft ? draft.text : <span className='text-[#6d6f78]'>Message #{DISCORD.channel}</span>}
        </div>
        <Button.Root
          variant='primary'
          icon='ph--paper-plane-right--fill'
          label={draft ? `Send as ${draft.author}` : 'Sent'}
          disabled={!draft || !ready}
          data-testid='support-demo.discord.send'
          onClick={onSend}
        />
      </div>
    </div>
  );
};
