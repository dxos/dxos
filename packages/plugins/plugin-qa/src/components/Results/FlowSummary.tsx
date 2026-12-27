//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Flow, type FlowState, type ResultNode } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { isUntested } from '../NodeLabel/index.ts';

export type FlowSummaryProps = {
  node: ResultNode;
  flow: Flow;
  state?: FlowState;
  /** Opens the recording of the flow. */
  onWatch: (demo: ResultNode) => void;
};

/** What a flow is, why it has no results when it has none, and its demo when there is one. */
export const FlowSummary = ({ node, flow, state, onWatch }: FlowSummaryProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const demo = node.children.find(({ row }) => row?.kind === 'demo');
  return (
    <Layout.Flex column gap='sm' classNames='px-4 py-3 border-b border-separator' data-testid='qa.flow'>
      <Layout.Flex column>
        <h2 className='text-lg font-medium'>
          <span className='pe-2 font-mono text-sm font-normal text-fg-muted'>{flow.test}</span>
          {flow.title}
        </h2>
        <span className='font-mono text-xs break-all text-fg-muted'>{flow.file}</span>
      </Layout.Flex>
      {isUntested(state) && (
        <Layout.Flex gap='sm' classNames='text-sm' data-testid='qa.flow.untested'>
          <Icon.Icon icon='ph--circle-dashed--regular' classNames='mt-0.5 shrink-0 text-fg-subtle' />
          <Layout.Flex column gap='xs' classNames='min-w-0'>
            <span className='font-medium'>{t(`flow-state.${state}.title`)}</span>
            <span className='text-fg-muted'>{t(`flow-state.${state}.description`)}</span>
            {flow.automated.map((test) => (
              <span key={test} className='font-mono text-xs break-words text-fg-muted'>
                {test}
              </span>
            ))}
          </Layout.Flex>
        </Layout.Flex>
      )}
      {demo && (
        <Layout.Flex align='center' gap='sm' classNames='text-sm'>
          <Icon.Icon icon='ph--video-camera--regular' classNames='shrink-0 text-fg-subtle' />
          <span>{t('flow-demo.label')}</span>
          <Button.Root
            size='sm'
            icon='ph--play--regular'
            label={t('flow-demo.watch.label')}
            onClick={() => onWatch(demo)}
            data-testid='qa.flow.watch'
          />
        </Layout.Flex>
      )}
    </Layout.Flex>
  );
};

FlowSummary.displayName = 'FlowSummary';
