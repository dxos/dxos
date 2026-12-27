//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { AssistantOperation } from '#types';

import { createChat } from '../util/create-chat.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.CreateChat> = AssistantOperation.CreateChat.pipe(
  Operation.withHandler((input) => Effect.map(createChat(input), (object) => ({ object }))),
);

export default handler;
