//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import React, { useCallback, useEffect, useState } from 'react';

import { type Query } from '@dxos/echo';
import { translations } from '@dxos/react-ui-search/translations';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as SqliteClient from '@dxos/sql-sqlite/SqliteClient';

import { OrmBrowser } from '../components/OrmBrowser/index.ts';
import { type FixtureStats, type Projection, createFixture, crmMount, makeProjection } from '../orm/index.ts';

type StoryArgs = {
  companies: number;
  employees: number;
};

type Session = {
  projection: Projection;
  stats: FixtureStats;
  runtime: ManagedRuntime.ManagedRuntime<any, never>;
};

/**
 * Builds a foreign SQLite database in the page, mounts it, and browses it as ECHO objects.
 * No ECHO database, client or EDGE is involved: the objects come straight from SQL rows.
 */
const DefaultStory = ({ companies, employees }: StoryArgs) => {
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let disposed = false;
    const runtime = ManagedRuntime.make(SqliteClient.layerMemory({}).pipe(Layer.orDie));
    runtime
      .runPromise(
        Effect.gen(function* () {
          const stats = yield* createFixture({ companies, employees });
          const projection = yield* makeProjection(crmMount);
          return { stats, projection };
        }),
      )
      .then(
        (result) => !disposed && setSession({ ...result, runtime }),
        (cause) => !disposed && setError(String(cause)),
      );
    return () => {
      disposed = true;
      setSession(undefined);
      void runtime.dispose();
    };
  }, [companies, employees]);

  const runQuery = useCallback(
    <T,>(query: Query.Query<T>) => {
      if (!session) {
        return Promise.reject(new Error('Database is not ready.'));
      }
      return session.runtime.runPromise(session.projection.run(query));
    },
    [session],
  );

  if (error) {
    return (
      <Layout.Flex center classNames='h-full text-fg-muted' role='alert'>
        {error}
      </Layout.Flex>
    );
  }
  if (!session) {
    return (
      <Layout.Flex center classNames='h-full text-fg-muted' role='status'>
        Generating {companies.toLocaleString('en-US')} companies and {employees.toLocaleString('en-US')} employees…
      </Layout.Flex>
    );
  }

  return (
    <Layout.Flex column grow>
      <Layout.Flex classNames='p-2 text-xs text-fg-muted border-b border-separator' data-testid='orm.fixture'>
        SQLite fixture: {session.stats.companies.toLocaleString('en-US')} companies,{' '}
        {session.stats.employees.toLocaleString('en-US')} employees, built in {Math.round(session.stats.elapsedMs)} ms.
        Mapped onto Organization and Person.
      </Layout.Flex>
      <OrmBrowser runQuery={runQuery} />
    </Layout.Flex>
  );
};

const meta = {
  title: 'stories/stories-orm/Orm',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { companies: 10_000, employees: 100_000 },
};

export const Large: Story = {
  args: { companies: 50_000, employees: 500_000 },
};
