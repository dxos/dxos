//
// Copyright 2026 DXOS.org
//

import React, { type RefObject, useCallback, useEffect, useState } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';

import type * as Protocol from '../../workspace/Protocol.ts';
import { api } from '../client.ts';

/** Sent on `window` after any thread changes, so every card showing that file reads its threads again. */
export const THREADS_CHANGED = 'code-index:threads-changed';

export const announceThreads = () => window.dispatchEvent(new Event(THREADS_CHANGED));

/** Marks the gutter number of each line that has a thread, for `threads.css` to draw a dot by it. */
export const THREAD_MARK = 'data-thread';

/** A file's threads, read again whenever any thread changes. */
const useThreads = (path: string) => {
  const [threads, setThreads] = useState<readonly Protocol.CodeThread[]>([]);
  useEffect(() => {
    let live = true;
    const load = () =>
      api.listThreads(path).then(
        (result) => live && setThreads(result),
        () => live && setThreads([]),
      );
    void load();
    window.addEventListener(THREADS_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(THREADS_CHANGED, load);
    };
  }, [path]);
  return threads;
};

/**
 * The comment threads on the lines a card shows, listed under its code with Reply and Resolve, and
 * marked in its gutter.
 */
export const CardThreads = ({
  path,
  first,
  last,
  codeRef,
}: {
  path: string;
  /** The file's lines the card shows, from 1. */
  first: number;
  last: number;
  codeRef: RefObject<HTMLElement | null>;
}) => {
  const threads = useThreads(path).filter((thread) => thread.line >= first && thread.line <= last);
  const openLines = threads
    .filter((thread) => thread.status === 'open')
    .map((thread) => thread.line)
    .join(',');

  useEffect(() => {
    const code = codeRef.current;
    if (!code) {
      return;
    }
    const marked = new Set(openLines.split(',').map(Number));
    const mark = () => {
      for (const number of code.querySelectorAll('[data-testid=tree-card-code] .linenumber')) {
        const line = Number(number.textContent?.trim());
        number.toggleAttribute(THREAD_MARK, marked.has(line));
        number.setAttribute('title', `Comment on line ${line}`);
      }
    };
    mark();
    // The highlighter replaces its lines once its grammar loads, and again on a mode or wrap change.
    const observer = new MutationObserver(mark);
    observer.observe(code, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [openLines]);

  if (threads.length === 0) {
    return null;
  }
  return (
    <div className='flex flex-col gap-2 pt-2' data-testid='card-threads'>
      {threads.map((thread) => (
        <ThreadView key={thread.id} thread={thread} />
      ))}
    </div>
  );
};

const ThreadView = ({ thread }: { thread: Protocol.CodeThread }) => {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const resolved = thread.status === 'resolved';

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      announceThreads();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const send = useCallback(async () => {
    if (reply.trim() !== '' && (await run(() => api.replyThread(thread.id, reply.trim())))) {
      setReply('');
    }
  }, [reply, run, thread.id]);

  return (
    <div
      className='border-separator flex flex-col gap-1 rounded-md border p-2 text-sm'
      data-testid='card-thread'
      data-thread-id={thread.id}
      data-thread-status={thread.status}
    >
      <div className='text-fg-muted flex items-center gap-2 text-xs'>
        <span className='font-mono'>{thread.id}</span>
        <span>line {thread.line}</span>
        {resolved && <span data-testid='card-thread-resolved'>resolved</span>}
      </div>
      {/* A resolved thread keeps only its first message in view; it is reopened to read and answer the rest. */}
      {(resolved ? thread.messages.slice(0, 1) : thread.messages).map((message) => (
        <div key={message.created} className={resolved ? 'text-fg-muted' : undefined}>
          <span className='text-fg-muted me-2 text-xs'>{message.author}</span>
          <span className='whitespace-pre-wrap' data-testid='card-thread-message'>
            {message.text}
          </span>
        </div>
      ))}
      {!resolved && (
        <Input.Textarea
          rows={1}
          value={reply}
          placeholder='Reply…'
          onChange={(event) => setReply(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void send();
            }
          }}
          data-testid='card-thread-reply-text'
        />
      )}
      {error && <p className='text-sm text-rose-500'>{error}</p>}
      <div className='flex justify-end gap-2'>
        {!resolved && (
          <Button.Root
            variant='ghost'
            disabled={busy || reply.trim() === ''}
            onClick={() => void send()}
            data-testid='card-thread-reply'
          >
            Reply
          </Button.Root>
        )}
        <Button.Root
          variant='ghost'
          disabled={busy}
          onClick={() => void run(() => api.setThreadStatus(thread.id, resolved ? 'open' : 'resolved'))}
          data-testid='card-thread-status'
        >
          {resolved ? 'Reopen' : 'Resolve'}
        </Button.Root>
      </div>
    </div>
  );
};
