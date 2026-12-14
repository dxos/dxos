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

/** Where something was produced: the one fact of the line that is set apart from the rest. */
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
  origins?: readonly BlockOrigin[];
  tokens?: number;
  duration?: number;
  created?: string;
}>;

/** A block's origin, estimated tokens, how long it took and when it was produced, on one line. */
export const BlockInfoLine = ({ classNames, origins = [], tokens, duration, created }: BlockInfoLineProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <span
      className={mx(
        'inline-flex items-center gap-1 min-w-0 overflow-hidden text-xs text-fg-subtle tabular-nums whitespace-nowrap',
        classNames,
      )}
      data-testid='assistant.block-info'
    >
      {origins.map((origin) => (
        <OriginTag key={origin} origin={origin} />
      ))}
      <InfoParts
        parts={[
          ...(tokens ? [{ key: 'tokens', node: t('tokens.label', { tokens: formatTokens(tokens) }) }] : []),
          ...(duration !== undefined ? [{ key: 'duration', node: formatDuration(duration) }] : []),
          ...(created !== undefined ? [{ key: 'created', node: <ClockTime date={created} /> }] : []),
        ]}
      />
    </span>
  );
};

/** The `<blockinfo>` tag above an answer block. One still streaming carries nothing yet, and holds the line for it. */
export const BlockInfoWidget = ({ origin, tokens, duration, created }: WidgetProps) => (
  <div className='flex items-center h-6'>
    {typeof created === 'string' && (
      <BlockInfoLine
        origins={origin === 'local' || origin === 'edge' ? [origin] : []}
        tokens={typeof tokens === 'string' ? Number(tokens) : undefined}
        duration={typeof duration === 'string' ? Number(duration) : undefined}
        created={created}
      />
    )}
  </div>
);
