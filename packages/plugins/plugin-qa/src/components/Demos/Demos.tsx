//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useMemo } from 'react';

import { type Demo } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type Flow } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { formatMoment, formatOffset } from '../TestDetail/detail.ts';
import { DemoCard } from './DemoCard.tsx';
import { DemoHeader, DemoRows, useDemoColumns } from './DemoList.tsx';
import { DemoPlayer } from './DemoPlayer.tsx';
import { DemosLayout } from './layout.ts';
import { demoId, demoTitle } from './summary.ts';

const LAYOUT_ICON: Record<DemosLayout, string> = {
  cards: 'ph--squares-four--regular',
  list: 'ph--rows--regular',
};

/** In pixels; two stand beside each other next to an open player. */
const CARD_WIDTH = { min: 220, max: 360 };

export type DemosProps = {
  /** Newest first. */
  demos: readonly Demo[];
  flows: readonly Flow[];
  layout: DemosLayout;
  onLayoutChange: (layout: DemosLayout) => void;
  /** The demo that is open. */
  chosenId?: string;
  onChosenChange: (id: string | undefined) => void;
  /** Reads the demos before these; absent when there are none. */
  onOlder?: () => void;
  loading?: boolean;
  /** At the end of the toolbar. */
  actions?: ReactNode;
};

/** The recorded demos, newest first, as cards or as a list, with the chosen one to watch beside them. */
export const Demos = ({
  demos,
  flows,
  layout,
  onLayoutChange,
  chosenId,
  onChosenChange,
  onOlder,
  loading,
  actions,
}: DemosProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { ref, columns, wide, widest } = useDemoColumns();
  const items = useMemo(
    () =>
      demos.map((demo) => ({
        value: demoId(demo),
        label: t('demos.summary.label', {
          title: demoTitle(demo),
          length: formatOffset(demo.test.durationMs),
          date: formatMoment(demo.run.run.startedAt),
        }),
        demo,
      })),
    [demos, t],
  );
  // By id, so that a refresh gives the open player a link that works.
  const chosen = items.find(({ value }) => value === chosenId)?.demo;
  const isList = layout === 'list';

  return (
    <Layout.Flex grow classNames='@container min-w-0' data-testid='qa.demos'>
      {/* A narrow plank has room for one of the two, and the player closes back to the demos. */}
      <Layout.Flex grow classNames={chosen ? 'hidden min-w-0 @4xl:flex' : 'min-w-0'}>
        <Panel.Root classNames='bg-base-surface'>
          <Panel.Header>
            <Toolbar.Root>
              <Toolbar.ToggleGroup
                type='single'
                aria-label={t('demos.layout.label')}
                value={layout}
                onValueChange={(value) =>
                  onLayoutChange(DemosLayout.literals.find((option) => option === value) ?? layout)
                }
              >
                {DemosLayout.literals.map((option) => (
                  <ToggleGroup.Item
                    key={option}
                    value={option}
                    icon={LAYOUT_ICON[option]}
                    label={t(`demos.layout-${option}.label`)}
                  />
                ))}
              </Toolbar.ToggleGroup>
              {actions && <span className='grow' />}
              {actions}
            </Toolbar.Root>
          </Panel.Header>
          <Panel.Body>
            {items.length === 0 ? (
              <Status.Empty icon='ph--video-camera--regular'>{t('demos.empty.message')}</Status.Empty>
            ) : (
              <div ref={ref} className='flex h-full min-w-0 flex-col'>
                {isList && <DemoHeader columns={columns} wide={wide} widest={widest} />}
                <Listbox.Root
                  // The columns and the tiles are different grids.
                  key={layout}
                  items={items}
                  {...(isList ? { columns } : { tileWidth: CARD_WIDTH })}
                  value={chosen && chosenId ? [chosenId] : []}
                  onValueChange={([value]) => onChosenChange(value)}
                  classNames='dx-grow'
                >
                  <Listbox.Viewport>
                    <Listbox.Content
                      aria-label={t('demos.list.label')}
                      classNames={isList ? 'gap-x-trim-sm' : 'gap-3 p-4'}
                    >
                      {isList ? (
                        <DemoRows items={items} flows={flows} wide={wide} widest={widest} />
                      ) : (
                        items.map((item) => (
                          <Listbox.Item key={item.value} item={item} aria-label={item.label}>
                            <DemoCard demo={item.demo} flows={flows} />
                          </Listbox.Item>
                        ))
                      )}
                    </Listbox.Content>
                  </Listbox.Viewport>
                </Listbox.Root>
                {onOlder && (
                  <Layout.Flex justify='center' classNames='shrink-0 border-t border-separator p-1'>
                    <Button.Root
                      variant='ghost'
                      size='sm'
                      spin={loading}
                      disabled={loading}
                      icon='ph--caret-down--regular'
                      label={t('demos.older.label')}
                      onClick={onOlder}
                    />
                  </Layout.Flex>
                )}
              </div>
            )}
          </Panel.Body>
        </Panel.Root>
      </Layout.Flex>
      {chosen && (
        <Layout.Flex classNames='w-full shrink-0 border-s border-separator @4xl:w-[min(60%,44rem)]'>
          <DemoPlayer key={chosenId} demo={chosen} flows={flows} onClose={() => onChosenChange(undefined)} />
        </Layout.Flex>
      )}
    </Layout.Flex>
  );
};

Demos.displayName = 'Demos';
