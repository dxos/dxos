//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';

import { AssistantOperation } from '#types';

import { bindChatContext } from '../util/chat-context.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.BindChatContext> =
  AssistantOperation.BindChatContext.pipe(Operation.withHandler(bindChatContext));

export default handler;
