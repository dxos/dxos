//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useState } from 'react';

import { type FeedModel, type MessageRenderer } from '@dxos/react-ui-feed';
import * as Hooks from '@dxos/react-ui/Hooks';
import { type Message } from '@dxos/types';

import { formatTokens } from '../../tokens.ts';
import { translationKey } from '../../translations.ts';
import { type TurnSummary, findTurns, summarizeTurn } from '../../turn.ts';
import { type GetBlockInfo, type GetTurn, type ThreadLane } from '../../types.ts';
import { ClockTime, InfoParts, OriginTag, formatDuration } from '../../widgets/index.ts';

export type TurnSource = {
  model: FeedModel;
  /** The thread's renderer: a row it renders nothing for is not on screen, so it carries no separator. */
  renderer: MessageRenderer;
  getBlockInfo?: GetBlockInfo;
  getTurn?: GetTurn;
};

export type TurnSeparatorProps = TurnSource & {
  edge: 'begin' | 'end';
  /** Id of the row the separator is drawn at. */
  id: string;
  getLane?: (message: Message.Message) => ThreadLane | undefined;
};

/** The rule where a turn begins or ends: where it ran on both, and what it took at its end. Nothing at any other row. */
export const TurnSeparator = (props: TurnSeparatorProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const turn = useTurnEdge(props);
  if (!turn) {
    return null;
  }

  const { edge } = props;
  const { origins, models, requests, inputTokens, outputTokens, started, ended, failed } = turn;
  const label = t(edge === 'begin' ? 'turn-begin.label' : failed ? 'turn-failed.label' : 'turn-end.label');
  const rule = <span className='flex-1 min-w-4 border-t border-separator' />;
  const parts =
    edge === 'begin'
      ? [{ key: 'started', node: <ClockTime date={started} /> }]
      : [
          ...(models.length > 0 ? [{ key: 'model', node: models.map(modelName).join(', ') }] : []),
          ...(requests > 0 ? [{ key: 'requests', node: t('turn-requests.label', { count: requests }) }] : []),
          ...(inputTokens + outputTokens > 0
            ? [
                {
                  key: 'tokens',
                  node: t('turn-tokens.label', {
                    input: formatTokens(inputTokens),
                    output: formatTokens(outputTokens),
                  }),
                },
              ]
            : []),
          ...(ended !== undefined
            ? [
                {
                  key: 'duration',
                  node: formatDuration(Math.max(0, Date.parse(ended) - Date.parse(started))),
                },
                { key: 'ended', node: <ClockTime date={ended} /> },
              ]
            : []),
        ];

  return (
    <div
      role='separator'
      aria-label={label}
      className='flex items-center gap-2 h-8 text-xs text-fg-muted tabular-nums whitespace-nowrap'
      data-testid={`assistant.turn-${edge}`}
    >
      {rule}
      <span className='font-medium'>{label}</span>
      {origins.map((origin) => (
        <OriginTag key={origin} origin={origin} />
      ))}
      <span className='flex items-center gap-1 overflow-hidden'>
        <InfoParts parts={parts} />
      </span>
      {rule}
    </div>
  );
};

TurnSeparator.displayName = 'TurnSeparator';

/** The model's own name out of its key, e.g. `claude-sonnet-5` of `dxn:com.anthropic.model.claude-sonnet-5.default`. */
const modelName = (model: string): string => model.match(/\.model\.([^:]+?)(?:\.default)?(?::.*)?$/)?.[1] ?? model;

type TurnEdge = TurnSummary & { failed: boolean };

/**
 * The turn that begins or ends at the row, kept current by the model rather than by the row: a turn grows in other rows,
 * and re-rendering every row for each chunk is what the list avoids.
 */
const useTurnEdge = (props: TurnSeparatorProps): TurnEdge | undefined => {
  const { model, renderer, id, edge, getBlockInfo, getTurn, getLane } = props;
  const [turn, setTurn] = useState(() => turnAt(props));
  useEffect(() => {
    const update = () =>
      setTurn((previous) => {
        const next = turnAt({ model, renderer, id, edge, getBlockInfo, getTurn, getLane });
        return JSON.stringify(next) === JSON.stringify(previous) ? previous : next;
      });
    update();
    return model.subscribe(update);
  }, [model, renderer, id, edge, getBlockInfo, getTurn, getLane]);

  return turn;
};

const turnAt = ({
  model,
  renderer,
  id,
  edge,
  getBlockInfo,
  getTurn,
  getLane,
}: TurnSeparatorProps): TurnEdge | undefined => {
  const turns = findTurns(model.messages, { getTurn, laneOf: (message) => getLane?.(message)?.id });
  const turn = turns.find(({ rows }) => rows.some((row) => row.id === id));
  if (!turn) {
    return undefined;
  }
  const visible = (row: Message.Message) => !!model.textOf(row.id, renderer);
  const row = edge === 'begin' ? turn.rows.find(visible) : turn.rows.findLast(visible);
  // With no record of the turn, the last one is over once nothing streams.
  const running = turn.info ? turn.info.status === 'running' : turn === turns.at(-1) && !!model.streamingId;
  if (row?.id !== id || (edge === 'end' && running)) {
    return undefined;
  }
  return { ...summarizeTurn(turn, getBlockInfo), failed: turn.info?.status === 'failed' };
};
