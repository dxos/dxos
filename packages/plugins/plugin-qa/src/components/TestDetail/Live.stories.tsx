//
// Copyright 2026 DXOS.org
//

import { useAtomRefresh, useAtomValue } from '@effect/atom-react';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import React, { useMemo, useState } from 'react';

import { type Matrix, QaService } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type Selection } from '#model';
import { translations } from '#translations';

import { QaNamespace } from '../../namespace.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { Notice } from './Notice.tsx';
import { makeQueries } from './queries.ts';
import { TestDetailPanel } from './TestDetailPanel.tsx';
import { testDetailTranslations } from './translations.ts';

const ENV = {
  VITE_QA_URL: import.meta.env.VITE_QA_URL,
  VITE_QA_TOKEN: import.meta.env.VITE_QA_TOKEN,
};

const Setup = ({ missing }: { missing: readonly string[] }) => (
  <Layout.Flex column gap='md' classNames='p-4 max-w-2xl'>
    <Notice alert tone='warning' title={`${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not set`}>
      <span className='text-fg-muted'>
        This story reads the QA service. Set the address and a read token, then restart Storybook, which reads them only
        when it starts.
      </span>
    </Notice>
    <pre className='overflow-x-auto rounded-sm bg-group-surface p-3 font-mono text-sm'>
      {[
        'export VITE_QA_URL=<address of the QA service>',
        'export VITE_QA_TOKEN=<a token that can only read>',
        'moon run storybook-react:serve-nodeps -- --port=<free port>',
      ].join('\n')}
    </pre>
    <p className='text-sm text-fg-muted'>
      The page holds the token, so use one that cannot push, and do not build a Storybook for others with it set.
    </p>
  </Layout.Flex>
);

type TestListProps = { matrix: Matrix; selected?: string; onSelect: (testId: string) => void };

const TestList = ({ matrix, selected, onSelect }: TestListProps) => {
  const tests = useMemo(
    () =>
      matrix.rows
        .filter(({ stage }) => stage === undefined)
        .map(({ testId, path, variant, cells }) => ({
          item: {
            value: testId,
            label: [path.at(-1), variant].filter(Boolean).join(' · '),
            description: path.slice(0, -1).join(' › '),
          },
          last: cells.findLast((cell) => cell !== null),
        })),
    [matrix],
  );
  return (
    <Listbox.Root
      items={tests.map(({ item }) => item)}
      value={selected === undefined ? [] : [selected]}
      onValueChange={([testId]) => testId !== undefined && onSelect(testId)}
      virtual='variable'
    >
      <Listbox.Content aria-label='Tests'>
        <Listbox.Empty>The service has no results yet.</Listbox.Empty>
        {tests.map(({ item, last }) => (
          <Listbox.Item key={item.value} item={item}>
            <Layout.Block>{last && <StatusMark status={last.status} />}</Layout.Block>
            <Listbox.ItemText />
            <Listbox.ItemDescription />
          </Listbox.Item>
        ))}
      </Listbox.Content>
    </Listbox.Root>
  );
};

const LiveService = ({ url, token }: QaService.ClientOptions) => {
  const client = useMemo(() => QaService.makeClient({ url, token }), [url, token]);
  const { matrix: matrixAtom } = useMemo(() => makeQueries(client), [client]);
  const result = useAtomValue(matrixAtom);
  const refresh = useAtomRefresh(matrixAtom);
  const [selection, setSelection] = useState<Selection>();
  return (
    <Layout.Grid cols={['24rem', 'fill']} grow>
      <Panel.Root classNames='border-e border-separator'>
        <Panel.Header>
          <Toolbar.Root>
            <Toolbar.Text classNames='grow truncate'>{url}</Toolbar.Text>
            <Button.Root
              iconOnly
              variant='ghost'
              icon='ph--arrow-clockwise--regular'
              label='Read again'
              disabled={result.waiting}
              onClick={refresh}
            />
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body asChild>
          <ScrollArea.Root>
            <ScrollArea.Viewport>
              {AsyncResult.matchWithError(result, {
                onInitial: () => (
                  <Layout.Flex column gap='sm' classNames='p-4' role='status' aria-label='Loading'>
                    <Status.Skeleton />
                    <Status.Skeleton />
                    <Status.Skeleton />
                  </Layout.Flex>
                ),
                onError: (error) => (
                  <Notice alert tone='error' title='Could not read the results'>
                    <span className='text-fg-muted'>{QaService.describeFailure(error)}</span>
                  </Notice>
                ),
                onDefect: (defect) => (
                  <Notice alert tone='error' title='Could not read the results'>
                    <span className='text-fg-muted'>{String(defect)}</span>
                  </Notice>
                ),
                onSuccess: ({ value }) => (
                  <TestList
                    matrix={value}
                    selected={selection?.testId}
                    onSelect={(testId) => setSelection({ testId })}
                  />
                ),
              })}
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Body>
      </Panel.Root>
      {selection ? (
        <TestDetailPanel client={client} selection={selection} onSelectionChange={setSelection} />
      ) : (
        <Status.Empty icon='ph--cursor-click--regular'>Select a test.</Status.Empty>
      )}
    </Layout.Grid>
  );
};

const LiveStory = () => {
  const missing = Object.entries(ENV).flatMap(([name, value]) => (value ? [] : [name]));
  return missing.length > 0 ? (
    <Setup missing={missing} />
  ) : (
    <LiveService url={String(ENV.VITE_QA_URL)} token={String(ENV.VITE_QA_TOKEN)} />
  );
};

const meta = {
  title: 'plugins/plugin-qa/Live',
  render: LiveStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', classNames: 'bg-base-surface' })],
  // It needs the service, which a test run does not have.
  tags: ['!test'],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, { 'en-US': { [QaNamespace.key]: testDetailTranslations } }],
  },
} satisfies Meta<typeof LiveStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
