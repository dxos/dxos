//
// Copyright 2026 DXOS.org
//

import { isPrompt } from '@dxos/react-ui-feed';
import { type Message } from '@dxos/types';

import { type BlockOrigin, type GetBlockInfo, type GetTurn, type TurnInfo, getDelivery, isLaneRow } from './types.ts';

/** The rows of one turn, in thread order; those of turns running side by side interleave. */
export type Turn = {
  readonly rows: readonly Message.Message[];
  /** What the agent recorded of it; absent in a chat with no such record, where a prompt starts each turn. */
  readonly info?: TurnInfo;
};

export type FindTurnsOptions = {
  getTurn?: GetTurn;
  laneOf?: (message: Message.Message) => string | undefined;
};

/**
 * The turns of a thread. A row with no recorded turn (one still streaming, or of an older chat) joins the turn before it
 * in its lane, unless it is a prompt or that turn is over. A prompt the agent has not taken up is in no turn yet.
 */
export const findTurns = (
  messages: readonly Message.Message[],
  { getTurn, laneOf }: FindTurnsOptions = {},
): readonly Turn[] => {
  type Open = { rows: Message.Message[]; info?: TurnInfo };
  const turns: Open[] = [];
  const recorded = new Map<string, Open>();
  const latest = new Map<string | undefined, Open>();
  const open = (info?: TurnInfo): Open => {
    const turn = { rows: [], info };
    turns.push(turn);
    return turn;
  };
  for (const message of messages) {
    const delivery = getDelivery(message);
    if (isLaneRow(message) || (delivery !== undefined && delivery !== 'read')) {
      continue;
    }
    const lane = laneOf?.(message);
    const info = getTurn?.(message);
    const previous = latest.get(lane);
    let turn: Open;
    if (info) {
      turn = recorded.get(info.id) ?? open(info);
      recorded.set(info.id, turn);
    } else {
      const over = previous?.info !== undefined && previous.info.status !== 'running';
      turn = previous === undefined || over || isPrompt(message) ? open() : previous;
    }
    turn.rows.push(message);
    latest.set(lane, turn);
  }
  return turns;
};

/** What one turn took. */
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
  /** ISO time of its last answer; absent until there is one. */
  readonly ended?: string;
};

const ORIGINS: readonly BlockOrigin[] = ['local', 'edge'];

export const summarizeTurn = ({ rows, info }: Turn, getBlockInfo?: GetBlockInfo): TurnSummary => {
  const origins = new Set<BlockOrigin>();
  const models = new Set<string>();
  let requests = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let ended: number | undefined;
  for (const message of rows) {
    // A prompt is the reader's: where and when it was typed says nothing about the work on it.
    if (isPrompt(message)) {
      continue;
    }
    const infos = getBlockInfo?.(message);
    message.blocks.forEach((block, index) => {
      const info = infos?.[index];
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

  return {
    origins: ORIGINS.filter((origin) => origins.has(origin)),
    models: [...models],
    requests,
    inputTokens,
    outputTokens,
    started: info?.started ?? rows[0].created,
    ...(ended !== undefined ? { ended: new Date(ended).toISOString() } : {}),
  };
};
