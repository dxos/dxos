//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Suspects } from '@dxos/qa';
import * as HoverCard from '@dxos/react-ui/HoverCard';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';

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
  const items = commits.map(({ hash, title }) => ({ value: hash, label: title }));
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
      <HoverCard.Content arrow={false} classNames='w-md' onClick={(event) => event.stopPropagation()}>
        <Layout.Container gutter='none'>
          <Listbox.Root items={items} selectionMode='none' columns='minmax(0, 1fr)' classNames='max-h-80'>
            <Listbox.Viewport>
              <Listbox.Content aria-label={t('suspects.list.label')}>
                {commits.map((commit, index) => (
                  <Listbox.Item key={commit.hash} item={items[index]} classNames='py-1 text-sm'>
                    <CommitText commit={commit} repository={repository} />
                  </Listbox.Item>
                ))}
              </Listbox.Content>
            </Listbox.Viewport>
          </Listbox.Root>
        </Layout.Container>
      </HoverCard.Content>
    </HoverCard.Root>
  );
};

SuspectLabel.displayName = 'SuspectLabel';
