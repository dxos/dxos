//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';

import { api } from '../client.ts';
import { type Anchor, anchorAt, describeAnchor, gutterAnchorAt } from '../commentAnchor.ts';
import { announceThreads } from './CardThreads.tsx';

type Open = { readonly anchor: Anchor; readonly x: number; readonly y: number };

type Filing =
  | { readonly phase: 'editing' }
  | { readonly phase: 'sending' }
  | { readonly phase: 'started'; readonly id: string }
  | { readonly phase: 'failed'; readonly message: string };

const caretAt = (x: number, y: number): { readonly node: Node; readonly offset: number } | undefined => {
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y);
    return position ? { node: position.offsetNode, offset: position.offset } : undefined;
  }
  const range = document.caretRangeFromPoint(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : undefined;
};

/**
 * A click on a card's gutter number, or Alt+click on a tree node, a card or a line of a card's code,
 * starts a comment thread there: in the viewed repository's own thread store, not as an issue.
 */
export const CommentPopover = () => {
  const [open, setOpen] = useState<Open | undefined>(undefined);
  const [text, setText] = useState('');
  const [filing, setFiling] = useState<Filing>({ phase: 'editing' });

  useEffect(() => {
    // Capture, so a row or a card does not also take the click as a selection.
    const handleClick = (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.button !== 0 || !(event.target instanceof Element)) {
        return;
      }
      if (event.target.closest('[data-testid=comment-popover]')) {
        return;
      }
      const anchor = event.altKey
        ? anchorAt(event.target, caretAt(event.clientX, event.clientY))
        : gutterAnchorAt(event.target);
      if (!anchor) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setText('');
      setFiling({ phase: 'editing' });
      setOpen({ anchor, x: event.clientX, y: event.clientY });
    };
    const handleKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(undefined);
    window.addEventListener('click', handleClick, true);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClick, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const submit = useCallback(async () => {
    if (!open || text.trim() === '') {
      return;
    }
    setFiling({ phase: 'sending' });
    try {
      const { anchor } = open;
      const thread = await api.startThread(
        anchor.path !== undefined && anchor.line !== undefined
          ? { path: anchor.path, line: anchor.line, text: text.trim() }
          : { id: anchor.id, text: text.trim() },
      );
      announceThreads();
      setFiling({ phase: 'started', id: thread.id });
    } catch (error) {
      setFiling({ phase: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  }, [open, text]);

  if (!open) {
    return null;
  }
  return createPortal(
    <div
      className='bg-base-surface border-separator fixed z-50 flex w-[360px] flex-col gap-2 rounded-md border p-3 shadow-lg'
      style={{
        left: Math.max(8, Math.min(open.x, window.innerWidth - 368)),
        top: Math.max(8, Math.min(open.y + 8, window.innerHeight - 220)),
      }}
      data-testid='comment-popover'
    >
      <div className='text-fg-muted truncate text-xs' data-testid='comment-anchor'>
        {describeAnchor(open.anchor)}
      </div>
      {filing.phase === 'started' ? (
        <p className='text-sm' data-testid='comment-started'>
          Started <span className='font-mono'>{filing.id}</span>.
        </p>
      ) : (
        <>
          <Input.Textarea
            autoFocus
            rows={3}
            value={text}
            placeholder='Comment…'
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void submit();
              }
            }}
            data-testid='comment-text'
          />
          {filing.phase === 'failed' && <p className='text-sm text-rose-500'>{filing.message}</p>}
        </>
      )}
      <div className='flex justify-end gap-2'>
        <Button.Root variant='ghost' onClick={() => setOpen(undefined)} data-testid='comment-close'>
          Close
        </Button.Root>
        {filing.phase !== 'started' && (
          <Button.Root
            variant='primary'
            disabled={filing.phase === 'sending' || text.trim() === ''}
            onClick={() => void submit()}
            data-testid='comment-submit'
          >
            {filing.phase === 'sending' ? 'Sending…' : 'Comment'}
          </Button.Root>
        )}
      </div>
    </div>,
    document.body,
  );
};
