//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Demo } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';

import { type Flow } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { formatOffset } from '../TestDetail/detail.ts';
import { useWidth } from '../TestDetail/useWidth.ts';
import { DemoCommit, FlowName } from './DemoText.tsx';
import { demoFlows, demoPackage, demoTitle } from './summary.ts';

/** In pixels: from the first there is room for what a demo shows, from the second also for its commit. */
const WIDE = 640;
const WIDEST = 1000;

export type DemoItem = { value: string; label: string; demo: Demo };

export type DemoListProps = { items: readonly DemoItem[]; flows: readonly Flow[] };

/** The demos as rows of a table, inside a `Listbox.Root` with the columns of {@link useDemoColumns}. */
export const DemoRows = ({ items, flows, wide, widest }: DemoListProps & Pick<DemoColumns, 'wide' | 'widest'>) => (
  <>
    {items.map((item) => {
      const { demo } = item;
      const [flow] = demoFlows(demo, flows);
      return (
        <Listbox.Item key={item.value} item={item} classNames='text-sm' data-testid='qa.demos.row'>
          <span className='truncate' title={item.label}>
            {demoTitle(demo)}
          </span>
          {wide && <span className='flex min-w-0'>{flow && <FlowName flow={flow} />}</span>}
          {wide && (
            <span className='truncate text-fg-muted' title={demo.test.path[0]}>
              {demoPackage(demo)}
            </span>
          )}
          {widest && (
            <span className='flex min-w-0 text-fg-muted'>
              <DemoCommit source={demo.run.source} />
            </span>
          )}
          <span className='truncate text-fg-muted'>
            <Typography.Timestamp date={demo.run.run.startedAt} variant='relative' />
          </span>
          <span className='text-end tabular-nums text-fg-muted'>{formatOffset(demo.test.durationMs)}</span>
        </Listbox.Item>
      );
    })}
  </>
);

DemoRows.displayName = 'DemoRows';

export type DemoColumns = {
  ref: (element: HTMLElement | null) => void;
  columns: string;
  wide: boolean;
  widest: boolean;
};

/** The columns there is room for beside the title, the date and the length. */
export const useDemoColumns = (): DemoColumns => {
  const { ref, width } = useWidth();
  const wide = width >= WIDE;
  const widest = width >= WIDEST;
  const columns = [
    'minmax(0, 3fr)',
    ...(wide ? ['minmax(0, 3fr)', 'minmax(0, 1.5fr)'] : []),
    ...(widest ? ['minmax(0, 3fr)'] : []),
    '7rem',
    '3.5rem',
  ].join(' ');
  return { ref, columns, wide, widest };
};

export const DemoHeader = ({ columns, wide, widest }: Omit<DemoColumns, 'ref'>) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Layout.Grid
      aria-hidden
      classNames='shrink-0 gap-x-trim-sm border-b border-separator px-4 py-1.5 text-xs text-fg-muted *:truncate *:first:ps-2 *:last:pe-2'
      style={{ gridTemplateColumns: columns }}
    >
      <span>{t('demos.title.label')}</span>
      {wide && <span>{t('demos.flow.label')}</span>}
      {wide && <span>{t('demos.package.label')}</span>}
      {widest && <span>{t('demos.commit.label')}</span>}
      <span>{t('demos.recorded.label')}</span>
      <span className='text-end'>{t('demos.length.label')}</span>
    </Layout.Grid>
  );
};

DemoHeader.displayName = 'DemoHeader';
