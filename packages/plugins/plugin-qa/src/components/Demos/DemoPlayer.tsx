//
// Copyright 2026 DXOS.org
//

import React, { Fragment, type ReactNode } from 'react';

import { type Demo } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';

import { type Flow } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitText, useCommits } from '../Commits/index.ts';
import { webPage } from '../links.ts';
import { Artifacts } from '../TestDetail/Artifacts.tsx';
import { formatMoment } from '../TestDetail/detail.ts';
import { DetailFrame } from '../TestDetail/DetailFrame.tsx';
import { demoFlows, demoTitle, demoVideo } from './summary.ts';

export type DemoPlayerProps = { demo: Demo; flows: readonly Flow[]; onClose: () => void };

/** A demo to watch, with its chapters to jump to, and what it was recorded of. */
export const DemoPlayer = ({ demo, flows, onClose }: DemoPlayerProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { run, source } = demo.run;
  const commit = useCommits().history.get(source.commit);
  const video = demoVideo(demo);
  const page = webPage(demo.run.run.url);
  const shown = demoFlows(demo, flows);

  const facts: [label: string, value: ReactNode][] = [
    ...(shown.length > 0
      ? [
          [
            t('demos.flow.label'),
            shown.map(({ id, test, title }) => (
              <div key={id} title={id}>
                <span className='font-mono text-fg-muted'>{test}</span>
                {title && ` ${title}`}
              </div>
            )),
          ] satisfies [string, ReactNode],
        ]
      : []),
    [t('demos.package.label'), demo.test.path.length > 1 && demo.test.path[0]],
    [t('demos.recorded.label'), formatMoment(run.startedAt)],
    [
      t('demos.commit.label'),
      <Fragment key='commit'>
        {commit ? (
          <CommitText commit={commit} repository={source.repository} />
        ) : (
          <Typography.Link
            href={`https://github.com/${source.repository}/commit/${source.commit}`}
            classNames='font-mono'
          >
            {source.commit.slice(0, 10)}
          </Typography.Link>
        )}
        {source.dirty && <span className='text-fg-muted'> {t('demos.uncommitted.label')}</span>}
      </Fragment>,
    ],
  ];

  return (
    <DetailFrame heading={demoTitle(demo)} onClose={onClose}>
      {video ? (
        <Artifacts artifacts={[video]} stages={demo.test.stages} />
      ) : (
        <Layout.Flex align='center' gap='sm' classNames='text-sm text-fg-muted'>
          <Icon.Icon icon='ph--video-camera-slash--regular' classNames='shrink-0' />
          {t('demos.no-video.message')}
        </Layout.Flex>
      )}
      {page && (
        <Typography.Link href={page} classNames='text-sm'>
          {t('demos.hosted.label')}
        </Typography.Link>
      )}
      <dl className='grid grid-cols-[max-content_minmax(0,1fr)] gap-x-trim-md gap-y-trim-xs text-sm'>
        {facts.map(
          ([label, value]) =>
            value && (
              <Fragment key={label}>
                <dt className='text-fg-muted'>{label}</dt>
                <dd className='min-w-0 wrap-anywhere'>{value}</dd>
              </Fragment>
            ),
        )}
      </dl>
    </DetailFrame>
  );
};

DemoPlayer.displayName = 'DemoPlayer';
