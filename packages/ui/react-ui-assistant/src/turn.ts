//
// Copyright 2026 DXOS.org
//

import { isPrompt } from '@dxos/react-ui-feed';
import { type Message } from '@dxos/types';

import { type BlockOrigin, type GetBlockInfo, isLaneRow } from './types.ts';

/** What one turn took, from its prompt to its last answer. */
export type TurnSummary = {
  /** Where the turn's answers were produced, `local` first; empty while none of them says. */
  readonly origins: readonly BlockOrigin[];
  readonly models: readonly string[];
  /** Requests made to the model. */
  readonly requests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** ISO time the turn began. */
  readonly started: string;
  /** Milliseconds from then to the last answer; absent until there is one. */
  readonly duration?: number;
};

const ORIGINS: readonly BlockOrigin[] = ['local', 'edge'];

/**
 * Sums the turn whose first row is `messages[index]`: every row up to the next prompt. In a chat running several
 * requests at once their rows interleave, so only rows of the first one's lane count.
 */
export const summarizeTurn = (
  messages: readonly Message.Message[],
  index: number,
  {
    getBlockInfo,
    laneOf = () => undefined,
  }: { getBlockInfo?: GetBlockInfo; laneOf?: (message: Message.Message) => string | undefined } = {},
): TurnSummary | undefined => {
  const first = messages[index];
  if (!first) {
    return undefined;
  }

  const lane = laneOf(first);
  const origins = new Set<BlockOrigin>();
  const models = new Set<string>();
  let requests = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let ended: number | undefined;
  for (let position = index; position < messages.length; position++) {
    const message = messages[position];
    if (isLaneRow(message) || laneOf(message) !== lane) {
      continue;
    }
    if (isPrompt(message)) {
      if (position > index) {
        break;
      }
      continue;
    }

    const infos = getBlockInfo?.(message);
    message.blocks.forEach((block, blockIndex) => {
      const info = infos?.[blockIndex];
      if (info?.origin) {
        origins.add(info.origin);
      }
      ended = Math.max(ended ?? 0, Date.parse(info?.created ?? message.created));
      if (block._tag === 'stats') {
        requests++;
        inputTokens += block.usage?.inputTokens ?? 0;
        outputTokens += block.usage?.outputTokens ?? 0;
        if (block.model) {
          models.add(block.model);
        }
      }
    });
  }

  const started = getBlockInfo?.(first)[0]?.created ?? first.created;
  return {
    origins: ORIGINS.filter((origin) => origins.has(origin)),
    models: [...models],
    requests,
    inputTokens,
    outputTokens,
    started,
    ...(ended !== undefined ? { duration: Math.max(0, ended - Date.parse(started)) } : {}),
  };
};
