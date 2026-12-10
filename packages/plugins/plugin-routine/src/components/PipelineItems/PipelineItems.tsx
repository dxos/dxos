//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { StatusList, type StatusListStatus } from '@dxos/react-ui-list';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { RoutineNamespace } from '../../namespace.ts';

/** Where one item stands in one stage. */
export type PipelineItemStage = {
  readonly id: string;
  readonly status: 'working' | 'success' | 'failed';
  /** What the stage did, or why it failed. */
  readonly detail?: string;
};

/** One item a pipeline processed, and the stages it reached. */
export type PipelineItem = {
  readonly id: string;
  readonly title?: string;
  readonly stages: readonly PipelineItemStage[];
};

export type PipelineItemsProps = {
  /** Newest first. */
  readonly items: readonly PipelineItem[];
};

/** A card per item, a row per stage it reached with what the stage did: how a run read each item. */
export const PipelineItems = ({ items }: PipelineItemsProps) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);
  const statusLabel = (status: StatusListStatus) => t(`pipeline.item.status.${status}.label`);
  return (
    <ScrollArea.Root orientation='vertical' classNames='dx-grow'>
      <ScrollArea.Viewport>
        <Layout.Flex column gap='md' classNames='p-trim-md' data-testid='routine.pipeline.items'>
          {items.map((item) => (
            <StatusList.Root
              key={item.id}
              aria-label={item.title ?? item.id}
              data-testid='routine.pipeline.item'
              data-item={item.id}
            >
              <Card.Header>
                <Card.Title>{item.title ?? item.id}</Card.Title>
              </Card.Header>
              {item.stages.map((stage) => (
                <StatusList.Item
                  key={stage.id}
                  status={stage.status}
                  statusLabel={statusLabel(stage.status)}
                  data-stage={stage.id}
                  data-status={stage.status}
                  data-testid='routine.pipeline.item.stage'
                >
                  {stage.detail ? `${stage.id}: ${stage.detail}` : stage.id}
                </StatusList.Item>
              ))}
            </StatusList.Root>
          ))}
        </Layout.Flex>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

PipelineItems.displayName = 'PipelineItems';
