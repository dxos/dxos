//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import type * as Util from '@dxos/react-ui/Util';
import { getStyles, mx } from '@dxos/ui-theme';

import { AssistantNamespace } from '../../namespace.ts';
import {
  type ContextCategoryId,
  type ContextWindowBreakdown,
  formatContextWindowSummary,
  formatTokenCount,
} from './context-window.ts';

const CATEGORY_LABEL_KEYS: Record<ContextCategoryId, string> = {
  instructions: 'details.context-window.instructions',
  skills: 'details.context-window.skills',
  context: 'details.context-window.context',
  messages: 'details.context-window.messages',
  tools: 'details.context-window.tools',
  other: 'details.context-window.other',
};

export type ContextWindowGraphicProps = Util.ThemedClassName<{
  breakdown: ContextWindowBreakdown;
}>;

/**
 * Stacked horizontal bar and legend showing how the model's context window is partitioned across
 * instructions, active skills, bound context, conversation messages (with the part of them that is tool calls and
 * results), tool definitions, what is not estimated, and remaining headroom.
 */
export const ContextWindowGraphic = ({ breakdown, classNames }: ContextWindowGraphicProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const { segments, contextWindow, freeTokens, cachedTokens, modelLabel, toolActivityTokens, usedTokens } = breakdown;
  const denominator = contextWindow && contextWindow > 0 ? contextWindow : Math.max(1, usedTokens);

  return (
    <Layout.Flex column gap='sm' classNames={['px-2 py-1.5', classNames]}>
      <Layout.Flex
        role='img'
        aria-label={`${t('details.context-window.title')}: ${formatContextWindowSummary(breakdown)}`}
        data-testid='assistant.details.context-window.bar'
        classNames='w-full h-2.5 rounded-xs overflow-hidden bg-hover-surface border border-separator-subtle gap-px'
      >
        {segments.map((segment) => {
          const label = t(CATEGORY_LABEL_KEYS[segment.id]);
          const percent = Math.round((segment.tokens / denominator) * 100);
          return (
            <span
              key={segment.id}
              data-testid={`assistant.details.context-window.segment.${segment.id}`}
              title={`${label}: ${formatTokenCount(segment.tokens)} (${percent}%)`}
              className={mx('h-full min-w-1 transition-[width]', getStyles(segment.hue).bg)}
              style={{ width: `${Math.min(100, segment.fraction * 100)}%` }}
            />
          );
        })}
      </Layout.Flex>
      <Layout.Flex wrap gap='sm' align='center'>
        {segments.map((segment) => {
          const label = t(CATEGORY_LABEL_KEYS[segment.id]);
          return (
            <Layout.Flex key={segment.id} gap='xs' align='center' classNames='text-xs'>
              <span className={mx('size-2 rounded-full shrink-0', getStyles(segment.hue).bg)} />
              <span
                className='text-fg-muted'
                title={segment.id === 'other' ? t('details.context-window.other.description') : undefined}
              >
                {label}
              </span>
              <span className='text-fg-subtle tabular-nums'>{formatTokenCount(segment.tokens)}</span>
            </Layout.Flex>
          );
        })}
        {freeTokens !== undefined && (
          <Layout.Flex gap='xs' align='center' classNames='text-xs'>
            <span className='size-2 rounded-full shrink-0 border border-separator bg-hover-surface' />
            <span className='text-fg-muted'>{t('details.context-window.free')}</span>
            <span className='text-fg-subtle tabular-nums'>{formatTokenCount(freeTokens)}</span>
          </Layout.Flex>
        )}
      </Layout.Flex>
      {toolActivityTokens > 0 && (
        <span
          className='text-xs text-fg-subtle tabular-nums'
          data-testid='assistant.details.context-window.tool-activity'
        >
          {t('details.context-window.tool-activity', { tokens: formatTokenCount(toolActivityTokens) })}
        </span>
      )}
      {(modelLabel || cachedTokens !== undefined) && (
        <span className='text-xs text-fg-subtle tabular-nums'>
          {[
            modelLabel,
            cachedTokens !== undefined &&
              t('details.context-window.cached', { tokens: formatTokenCount(cachedTokens) }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
    </Layout.Flex>
  );
};
