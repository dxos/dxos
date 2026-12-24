//
// Copyright 2026 DXOS.org
//

import { useEffect } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Message } from '@dxos/types';

import { settlePending } from '../pending.ts';

/**
 * While a chat is open, marks the assistant's replies that never came as failed: the app that was to write them may
 * have closed, so whoever looks at the chat does it.
 */
export const useSettlePending = (messages: readonly Message.Message[], enabled = true) => {
  const readOnly = ToolkitHooks.useReadOnly();
  useEffect(() => {
    if (!enabled || readOnly) {
      return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      const remaining = settlePending(messages);
      timeout = remaining === undefined ? undefined : setTimeout(settle, remaining);
    };
    settle();
    return () => clearTimeout(timeout);
  }, [messages, enabled, readOnly]);
};
