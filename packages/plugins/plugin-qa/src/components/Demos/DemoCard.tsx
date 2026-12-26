//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Demo } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Media from '@dxos/react-ui/Media';
import * as Typography from '@dxos/react-ui/Typography';

import { type Flow } from '#model';

import { formatOffset } from '../TestDetail/detail.ts';
import { DemoCommit, FlowName } from './DemoText.tsx';
import { demoFlows, demoPackage, demoStill, demoTitle } from './summary.ts';

const Still = ({ demo }: { demo: Demo }) => {
  const url = demoStill(demo);
  return (
    <div className='relative overflow-hidden rounded-sm border border-separator'>
      {url ? (
        // Its title is right below, so a reader need not hear it twice.
        <Media.Image src={url} alt='' />
      ) : (
        <Layout.Flex align='center' justify='center' classNames='aspect-video bg-group-surface text-fg-subtle'>
          <Icon.Icon icon='ph--video-camera--regular' size='lg' />
        </Layout.Flex>
      )}
      <span className='absolute end-1 bottom-1 rounded-xs bg-base-surface px-1 text-xs tabular-nums'>
        {formatOffset(demo.test.durationMs)}
      </span>
    </div>
  );
};

export type DemoCardProps = { demo: Demo; flows: readonly Flow[] };

/** What a demo shows, whose and when, under its still. */
export const DemoCard = ({ demo, flows }: DemoCardProps) => {
  const title = demoTitle(demo);
  const packageName = demoPackage(demo);
  return (
    <Layout.Flex column gap='xs' classNames='min-w-0 p-1' data-testid='qa.demos.card'>
      <Still demo={demo} />
      <span className='truncate font-medium' title={title}>
        {title}
      </span>
      <div className='truncate text-xs text-fg-muted' title={demo.test.path[0]}>
        {packageName && `${packageName} · `}
        <Typography.Timestamp date={demo.run.run.startedAt} variant='relative' />
      </div>
      {demoFlows(demo, flows).map((flow) => (
        <Layout.Flex key={flow.id} align='center' gap='xs' classNames='min-w-0 text-xs'>
          <Icon.Icon icon='ph--flow-arrow--regular' size='sm' classNames='shrink-0 text-fg-subtle' />
          <FlowName flow={flow} />
        </Layout.Flex>
      ))}
      <Layout.Flex align='center' gap='xs' classNames='min-w-0 text-xs text-fg-muted'>
        <Icon.Icon icon='ph--git-commit--regular' size='sm' classNames='shrink-0 text-fg-subtle' />
        <DemoCommit source={demo.run.source} />
      </Layout.Flex>
    </Layout.Flex>
  );
};

DemoCard.displayName = 'DemoCard';
