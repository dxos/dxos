//
// Copyright 2026 DXOS.org
//

import { useEffect } from 'react';

import { type Message } from '@dxos/types';

import * as PendingReply from '../../app-framework/PendingReply.ts';

/**
 * While a chat or comment thread is open, marks the assistant's replies that never came as failed: the app that was to
 * write them may have closed, so whoever looks at it does it. Not `enabled` where nothing may be written.
 */
export const useSettleOverdue = (messages: readonly Message.Message[], enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      const remaining = PendingReply.settleOverdue(messages);
      timeout = remaining === undefined ? undefined : setTimeout(settle, remaining);
    };
    settle();
    return () => clearTimeout(timeout);
  }, [messages, enabled]);
};
