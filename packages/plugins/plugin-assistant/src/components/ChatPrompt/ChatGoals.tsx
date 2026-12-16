//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Goals } from '@dxos/assistant';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { AssistantNamespace } from '../../namespace.ts';

const CHAT_GOALS_NAME = 'Chat.Goals';

/** How a goal in each state is drawn: its icon, and the tone of the icon and of the title. */
const STATES: Record<Goals.State, { icon: string; tone: string; title: string }> = {
  backlog: { icon: 'ph--circle-dashed--regular', tone: 'text-subdued', title: 'text-description' },
  todo: { icon: 'ph--circle--regular', tone: 'text-description', title: '' },
  active: { icon: 'ph--circle-notch--bold', tone: 'text-accent-text animate-spin', title: 'font-medium' },
  blocked: { icon: 'ph--pause-circle--regular', tone: 'text-warning-text', title: '' },
  completed: { icon: 'ph--check-circle--fill', tone: 'text-success-text', title: 'text-description line-through' },
  cancelled: { icon: 'ph--minus-circle--regular', tone: 'text-subdued', title: 'text-subdued line-through' },
  failed: { icon: 'ph--x-circle--regular', tone: 'text-error-text', title: 'text-description' },
};

const FINISHED: ReadonlySet<Goals.State> = new Set<Goals.State>(['completed', 'cancelled', 'failed']);

export type ChatGoalsProps = Util.ThemedClassName<{
  /** The goals in the order the agent added them. Plain values, so every state can be shown without an agent. */
  goals: readonly Goals.Goal[];
}>;

/**
 * The goals the agent keeps for a chat: what it will do, what it is doing and what it is waiting on, in the order
 * it planned them. Renders nothing while there are none, so a chat without goals looks as it did.
 */
export const ChatGoals = ({ classNames, goals }: ChatGoalsProps) => {
  const { t } = Hooks.useTranslation(AssistantNamespace.key);
  if (goals.length === 0) {
    return null;
  }

  const done = goals.filter((goal) => FINISHED.has(goal.state)).length;
  return (
    <div
      role='group'
      aria-label={t('goals.title')}
      data-testid='assistant.chat-goals'
      className={mx(
        'flex flex-col gap-1 py-2 px-3 rounded-md border border-separator bg-base-surface text-sm',
        classNames,
      )}
    >
      <div className='flex items-center justify-between text-xs text-description'>
        <span className='uppercase tracking-wide'>{t('goals.title')}</span>
        <span data-testid='assistant.chat-goals.progress'>
          {t('goals.progress.label', { done, total: goals.length })}
        </span>
      </div>
      <ul className='flex flex-col gap-0.5 max-h-48 overflow-y-auto'>
        {goals.map((goal) => {
          const { icon, tone, title } = STATES[goal.state];
          return (
            <li
              key={goal.id}
              data-testid='assistant.chat-goals.goal'
              data-state={goal.state}
              className='grid grid-cols-[min-content_1fr_min-content] items-start gap-2'
            >
              <Icon.Icon icon={icon} size='md' classNames={mx('mt-0.5 shrink-0', tone)} />
              <span className='min-w-0'>
                <span className={mx('break-words', title)}>{goal.title}</span>
                {goal.note && <span className='block text-xs text-description'>{goal.note}</span>}
              </span>
              <span className='whitespace-nowrap text-xs text-description'>{t(`goals.state.${goal.state}.label`)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

ChatGoals.displayName = CHAT_GOALS_NAME;
