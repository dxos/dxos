//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { ThreadOperation } from '#types';

export const handlers = OperationHandlerSet.lazy([
  ThreadOperation.AppendChannelMessage.pipe(Operation.lazyHandler(() => import('./append-channel-message.ts'))),
  ThreadOperation.AnswerMention.pipe(Operation.lazyHandler(() => import('./answer-mention.ts'))),
  ThreadOperation.SetReaction.pipe(Operation.lazyHandler(() => import('./set-reaction.ts'))),
  ThreadOperation.CreateChannel.pipe(Operation.lazyHandler(() => import('./create-channel.ts'))),
  ThreadOperation.SendMessageAlerts.pipe(Operation.lazyHandler(() => import('./send-message-alerts.ts'))),
  ThreadOperation.SendToChannel.pipe(Operation.lazyHandler(() => import('./send-to-channel.ts'))),
  ThreadOperation.UpdateMessage.pipe(Operation.lazyHandler(() => import('./update-message.ts'))),
  ThreadOperation.DeleteMessage.pipe(Operation.lazyHandler(() => import('./delete-message.ts'))),
  ThreadOperation.DeleteThread.pipe(Operation.lazyHandler(() => import('./delete-thread.ts'))),
  ThreadOperation.OpenDirect.pipe(Operation.lazyHandler(() => import('./open-direct.ts'))),
  ThreadOperation.ConnectChannel.pipe(Operation.lazyHandler(() => import('./connect-channel.ts'))),
  ThreadOperation.DisconnectChannel.pipe(Operation.lazyHandler(() => import('./disconnect-channel.ts'))),
  ThreadOperation.GetChannelStatus.pipe(Operation.lazyHandler(() => import('./get-channel-status.ts'))),
]);
