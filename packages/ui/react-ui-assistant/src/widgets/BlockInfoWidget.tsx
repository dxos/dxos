//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Tag from '@dxos/react-ui/Tag';
import type * as Util from '@dxos/react-ui/Util';
import { type WidgetProps } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';
import { Unit } from '@dxos/util';

import { formatTokens } from '../tokens.ts';
import { translationKey } from '../translations.ts';
import { type BlockOrigin } from '../types.ts';

/** Height of the line above a block, reserved before its widget paints. */
export const BLOCK_INFO_HEIGHT = 24;

/** Where a turn ran: the one fact of its separator that is set apart from the rest. */
export const OriginTag = ({ origin }: { origin: BlockOrigin }) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <Tag.Tag hue={origin === 'edge' ? 'sky' : 'amber'} data-testid='assistant.origin' data-origin={origin}>
      {t(`origin-${origin}.label`)}
    </Tag.Tag>
  );
};

export const formatDuration = (duration: number): string => Unit.Duration(duration).toString();

/** The time of day to the second, since the blocks of one turn are seconds apart. */
export const ClockTime = ({ date }: { date: string }) => (
  <time dateTime={date} title={new Date(date).toLocaleString()}>
    {new Date(date).toLocaleTimeString()}
  </time>
);

/** The parts that are there, with a dot between each two. */
export const InfoParts = ({ parts }: { parts: readonly { key: string; node: ReactNode }[] }) =>
  parts.map(({ key, node }, index) => (
    <React.Fragment key={key}>
      {index > 0 && <span aria-hidden>·</span>}
      <span className='shrink-0'>{node}</span>
    </React.Fragment>
  ));

export type BlockInfoLineProps = Util.ThemedClassName<{
  tokens?: number;
  duration?: number;
  /** A tool call's time in two: the model writing it, and the call running. */
  modelDuration?: number;
  executionDuration?: number;
  created?: string;
}>;

/** A block's estimated tokens, how long it took and when it was produced, on one line. */
export const BlockInfoLine = ({
  classNames,
  tokens,
  duration,
  modelDuration,
  executionDuration,
  created,
}: BlockInfoLineProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <span
      className={mx(
        'inline-flex items-center gap-1 overflow-hidden text-xs text-fg-subtle tabular-nums whitespace-nowrap',
        classNames,
      )}
      data-testid='assistant.block-info'
    >
      <InfoParts
        parts={[
          ...(tokens ? [{ key: 'tokens', node: t('tokens.label', { tokens: formatTokens(tokens) }) }] : []),
          ...(duration !== undefined ? [{ key: 'duration', node: formatDuration(duration) }] : []),
          ...(modelDuration !== undefined
            ? [{ key: 'model', node: t('model-duration.label', { duration: formatDuration(modelDuration) }) }]
            : []),
          ...(executionDuration !== undefined
            ? [
                {
                  key: 'execution',
                  node: t('execution-duration.label', { duration: formatDuration(executionDuration) }),
                },
              ]
            : []),
          ...(created !== undefined ? [{ key: 'created', node: <ClockTime date={created} /> }] : []),
        ]}
      />
    </span>
  );
};

/** The `<blockinfo>` tag above an answer block. One still streaming carries nothing yet, and holds the line for it. */
export const BlockInfoWidget = ({ tokens, duration, created }: WidgetProps) => (
  <div className='flex items-center h-6'>
    {typeof created === 'string' && (
      <BlockInfoLine
        tokens={typeof tokens === 'string' ? Number(tokens) : undefined}
        duration={typeof duration === 'string' ? Number(duration) : undefined}
        created={created}
      />
    )}
  </div>
);
