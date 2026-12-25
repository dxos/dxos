//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';

import { QaService } from '@dxos/qa';
import { Dnd } from '@dxos/react-ui-dnd';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type Design } from '#model';
import { translations } from '#translations';

import { Notice } from '../TestDetail/Notice.tsx';
import { QaDashboard } from './Dashboard.tsx';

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

const LiveDashboard = ({ url, token, design }: QaService.ClientOptions & { design: Design }) => {
  const client = useMemo(() => QaService.makeClient({ url, token }), [url, token]);
  return <QaDashboard client={client} design={design} />;
};

const LiveStory = ({ design }: { design: Design }) => {
  const missing = Object.entries(ENV).flatMap(([name, value]) => (value ? [] : [name]));
  return missing.length > 0 ? (
    <Setup missing={missing} />
  ) : (
    <LiveDashboard url={String(ENV.VITE_QA_URL)} token={String(ENV.VITE_QA_TOKEN)} design={design} />
  );
};

/** The dashboards over a running QA service. */
const meta: Meta<typeof LiveStory> = {
  title: 'plugins/plugin-qa/Live',
  component: LiveStory,
  decorators: [
    // The deck provides it in Composer.
    (Story) => (
      <Dnd.Root>
        <Story />
      </Dnd.Root>
    ),
    withTheme(),
    withLayout({ layout: 'fullscreen', classNames: 'flex bg-base-surface' }),
  ],
  // It needs the service, which a test run does not have.
  tags: ['!test'],
  parameters: { layout: 'fullscreen', translations },
};

export default meta;

type Story = StoryObj<typeof LiveStory>;

export const Overview: Story = { args: { design: 'overview' } };

export const Tests: Story = { args: { design: 'tests' } };

export const Flows: Story = { args: { design: 'flows' } };
