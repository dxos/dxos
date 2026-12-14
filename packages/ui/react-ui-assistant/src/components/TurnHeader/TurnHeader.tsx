//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useState } from 'react';

import { type FeedModel } from '@dxos/react-ui-feed';
import * as Hooks from '@dxos/react-ui/Hooks';
import { type Message } from '@dxos/types';

import { formatTokens } from '../../tokens.ts';
import { translationKey } from '../../translations.ts';
import { type TurnSummary, summarizeTurn } from '../../turn.ts';
import { type GetBlockInfo, type ThreadLane } from '../../types.ts';
import { ClockTime, InfoParts, OriginTag, formatDuration } from '../../widgets/index.ts';

export type TurnHeaderProps = {
  model: FeedModel;
  /** Id of the turn's first row. */
  id: string;
  getBlockInfo?: GetBlockInfo;
  getLane?: (message: Message.Message) => ThreadLane | undefined;
};

/** The rule above a turn's first row: where the turn ran, then what it took. */
export const TurnHeader = (props: TurnHeaderProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const summary = useTurnSummary(props);
  if (!summary) {
    return null;
  }

  const { origins, models, requests, inputTokens, outputTokens, duration, started } = summary;
  return (
    <div
      role='separator'
      aria-label={t('turn.label')}
      className='flex items-center gap-2 pb-2 text-xs text-fg-muted tabular-nums whitespace-nowrap'
      data-testid='assistant.turn'
    >
      {origins.map((origin) => (
        <OriginTag key={origin} origin={origin} />
      ))}
      <span className='flex items-center gap-1 min-w-0 overflow-hidden'>
        <InfoParts
          parts={[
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
            ...(duration !== undefined ? [{ key: 'duration', node: formatDuration(duration) }] : []),
            { key: 'started', node: <ClockTime date={started} /> },
          ]}
        />
      </span>
      <span className='flex-1 border-t border-separator' />
    </div>
  );
};

TurnHeader.displayName = 'TurnHeader';

/** The model's own name out of its key, e.g. `claude-sonnet-5` of `dxn:com.anthropic.model.claude-sonnet-5.default`. */
const modelName = (model: string): string => model.match(/\.model\.([^:]+?)(?:\.default)?(?::.*)?$/)?.[1] ?? model;

/**
 * The turn's summary, kept current by the model rather than by the row: the turn grows in the rows below this one, and
 * re-rendering every row for each chunk is what the list avoids.
 */
const useTurnSummary = ({ model, id, getBlockInfo, getLane }: TurnHeaderProps): TurnSummary | undefined => {
  const [summary, setSummary] = useState(() => summarize({ model, id, getBlockInfo, getLane }));
  useEffect(() => {
    const update = () =>
      setSummary((previous) => {
        const next = summarize({ model, id, getBlockInfo, getLane });
        return JSON.stringify(next) === JSON.stringify(previous) ? previous : next;
      });
    update();
    return model.subscribe(update);
  }, [model, id, getBlockInfo, getLane]);

  return summary;
};

const summarize = ({ model, id, getBlockInfo, getLane }: TurnHeaderProps): TurnSummary | undefined =>
  summarizeTurn(model.messages, model.indexOf(id), { getBlockInfo, laneOf: (message) => getLane?.(message)?.id });
