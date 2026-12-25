//
// Copyright 2026 DXOS.org
//

import React, { Fragment, type ReactNode } from 'react';

import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';

import { formatValue } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { webPage } from '../links.ts';
import { type RunView, formatMoment } from './detail.ts';

export type FactsProps = { view: RunView };

export const Facts = ({ view: { run: summary, test, machine } }: FactsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { run, source, machines } = summary;
  const repository = `https://github.com/${source.repository}`;
  const url = webPage(run.url);
  const runName = `${run.name}, ${formatMoment(run.startedAt)}`;
  const file = test?.file && `${test.file}${test.line === undefined ? '' : `:${test.line}`}`;

  const facts: [label: string, value: ReactNode][] = [
    [t('detail.fact.run.label'), url ? <Typography.Link href={url}>{runName}</Typography.Link> : runName],
    [
      t('detail.fact.commit.label'),
      <Fragment key='commit'>
        <Typography.Link href={`${repository}/commit/${source.commit}`} classNames='font-mono'>
          {source.commit.slice(0, 10)}
        </Typography.Link>
        <RunCommit source={source} classNames='max-w-full text-fg-muted' />
        {source.dirty && <span className='text-fg-muted'> {t('detail.fact.uncommitted.label')}</span>}
      </Fragment>,
    ],
    [t('detail.fact.branch.label'), source.branch],
    [
      t('detail.fact.pull-request.label'),
      source.pullRequest !== undefined && (
        <Typography.Link href={`${repository}/pull/${source.pullRequest}`}>#{source.pullRequest}</Typography.Link>
      ),
    ],
    [
      t('detail.fact.machine.label'),
      (machine ? [machine] : machines)
        .map(({ id, os, arch, cpus, memoryBytes }) =>
          [
            id,
            `${os} ${arch}`,
            cpus !== undefined && t('detail.fact.cpus.label', { count: cpus }),
            memoryBytes !== undefined && formatValue(memoryBytes, { unit: 'bytes' }),
          ]
            .filter(Boolean)
            .join(' · '),
        )
        .join(', '),
    ],
    [t('detail.fact.attempts.label'), test?.attempts],
    [
      t('detail.fact.flows.label'),
      test?.flows && test.flows.length > 0 && <span className='font-mono'>{test.flows.join(', ')}</span>,
    ],
    [
      t('detail.fact.file.label'),
      test?.file && (
        <Typography.Link
          href={`${repository}/blob/${source.commit}/${test.file}${test.line === undefined ? '' : `#L${test.line}`}`}
          classNames='font-mono'
        >
          {file}
        </Typography.Link>
      ),
    ],
  ];
  return (
    <dl className='grid grid-cols-[max-content_minmax(0,1fr)] gap-x-trim-md gap-y-trim-xs text-sm'>
      {facts.map(
        ([label, value]) =>
          value !== undefined &&
          value !== false &&
          value !== '' && (
            <Fragment key={label}>
              <dt className='text-fg-muted'>{label}</dt>
              <dd className='wrap-anywhere'>{value}</dd>
            </Fragment>
          ),
      )}
    </dl>
  );
};

Facts.displayName = 'Facts';
