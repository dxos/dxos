//
// Copyright 2026 DXOS.org
//

import { type FC, type ReactNode } from 'react';

import { createContext } from '@dxos/react-hooks';
import { type Message } from '@dxos/types';

import { type ThreadContextValue } from './types.ts';

/** The message the composer acts on: its text is edited in place of a new message, or the new message replies to it. */
export type ComposerTarget = { mode: 'edit' | 'reply'; message: Message.Message };

/**
 * Context provided by `Thread.Root` and consumed by its parts. Extends the
 * consumer-facing {@link ThreadContextValue} with internal coordination (e.g.
 * focusing the composer from the header's select affordance).
 */
export type ThreadContext = ThreadContextValue & {
  /** Register the composer's focus handler (set by `Thread.Textbox`). */
  registerComposerFocus: (focus: (() => void) | undefined) => void;
  /** Focus the thread composer (used by `Thread.Header`'s select affordance). */
  focusComposer: () => void;
  /** The message the composer edits or replies to; absent while it holds a plain new message. */
  target?: ComposerTarget;
  /** Edit or reply to a message in the composer, or stop (undefined); absent while the thread has no composer. */
  onTargetChange?: (target: ComposerTarget | undefined) => void;
};

export const [ThreadContextProvider, useThreadContext]: readonly [
  FC<ThreadContext & { children: ReactNode }>,
  (consumerName: string) => ThreadContext,
] = createContext<ThreadContext>('Thread');
