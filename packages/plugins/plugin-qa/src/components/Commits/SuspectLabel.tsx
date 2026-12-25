//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as HoverCard from '@dxos/react-ui/HoverCard';
import * as Icon from '@dxos/react-ui/Icon';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Suspects } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitText } from './CommitText.tsx';

export type SuspectLabelProps = { suspects: Suspects; repository: string };

/** What can have changed a test, in one line: the commit when there is one, how many when not, and the list on hover. */
export const SuspectLabel = ({ suspects, repository }: SuspectLabelProps) => {
  const { t } = useTranslation(QaNamespace.key);
  if (suspects.type !== 'commits') {
    return <span className='text-fg-muted'>{t(`suspects.${suspects.type}.label`)}</span>;
  }
  const { commits } = suspects;
  const [only] = commits;
  return (
    <HoverCard.Root positioning={{ placement: 'bottom-start' }}>
      <HoverCard.Trigger asChild>
        <span className='inline-flex max-w-full items-center gap-1' data-testid='qa.suspects'>
          <Icon.Icon icon='ph--git-commit--regular' size='xs' classNames='shrink-0 text-fg-subtle' />
          {commits.length === 1 ? (
            <span className='truncate'>
              {only.title} <span className='text-fg-muted'>· {only.author}</span>
            </span>
          ) : (
            <span className='truncate underline decoration-dotted underline-offset-2'>
              {t('suspects.one-of.label', { count: commits.length })}
            </span>
          )}
        </span>
      </HoverCard.Trigger>
      {/* A click in the card reaches the row it hangs from, which would select it. */}
      <HoverCard.Content arrow={false} classNames='max-w-md' onClick={(event) => event.stopPropagation()}>
        <ol className='flex max-h-80 flex-col gap-2 overflow-y-auto text-sm'>
          {commits.map((commit) => (
            <li key={commit.hash}>
              <CommitText commit={commit} repository={repository} />
            </li>
          ))}
        </ol>
      </HoverCard.Content>
    </HoverCard.Root>
  );
};

SuspectLabel.displayName = 'SuspectLabel';
