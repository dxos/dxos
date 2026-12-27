//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { Filter, Obj, Order, Query, Ref, Tag } from '@dxos/echo';
import { EID } from '@dxos/keys';
import { type Space, useSpaces } from '@dxos/react-client/echo';
import { withClientProvider } from '@dxos/react-client/testing';
import { translations } from '@dxos/react-ui-search/translations';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { TagIndex } from '@dxos/schema';
import * as SqliteClient from '@dxos/sql-sqlite/SqliteClient';
import { Organization, Person } from '@dxos/types';

import { type Annotations, type Label, OrmBrowser, type SpaceTypeStats } from '../components/OrmBrowser/index.ts';
import {
  type FixtureStats,
  type Projection,
  type QueryRun,
  createFixture,
  crmMount,
  makeProjection,
  mountProjection,
} from '../orm/index.ts';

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

  const loadStats = useCallback((): Promise<SpaceTypeStats[]> => {
    if (!session) {
      return Promise.resolve([]);
    }
    return session.runtime.runPromise(session.projection.stats());
  }, [session]);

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
      <OrmBrowser runQuery={runQuery} loadStats={loadStats} />
    </Layout.Flex>
  );
};

const LABELS: Omit<Label, 'uri'>[] = [
  { label: 'Customer', hue: 'emerald' },
  { label: 'Partner', hue: 'sky' },
  { label: 'Lead', hue: 'violet' },
];

/**
 * Creates what stars and labels on mapped rows need: the canonical starred tag, some user labels,
 * and the tag index that records which row carries which. All three are replicated objects.
 */
const createAnnotations = async (space: Space): Promise<Annotations> => {
  const index = space.db.add(TagIndex.make());
  const starred = await Tag.findOrCreate(space.db, {
    key: { source: Tag.CANONICAL_ORIGIN, id: 'starred' },
    label: 'Starred',
    hue: 'amber',
  });
  const labels: Label[] = [];
  for (const { label, hue } of LABELS) {
    const tag = await Tag.findOrCreate(space.db, { label, hue });
    labels.push({ uri: Obj.getURI(tag).toString(), label, hue });
  }
  return { index, starred: Obj.getURI(starred).toString(), labels };
};

/** Adds objects the space replicates, so the lists show them beside mapped rows. */
const seedSpace = async (space: Space) => {
  space.db.add(Obj.make(Organization.Organization, { name: 'Aardvark Replicated Co', status: 'active' }));
  const organizations = await space.db
    .query(Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc')).limit(2))
    .run();
  const mapped = organizations.find((organization) => Obj.getMeta(organization).keys.length > 0);
  if (mapped) {
    // The ref carries only the id: `Ref.make` would copy the row into the space.
    space.db.add(
      Obj.make(Person.Person, {
        fullName: 'Aaron Replicated',
        jobTitle: 'Lives in the space',
        organization: Ref.fromURI(EID.make({ spaceId: space.id, entityId: mapped.id })),
      }),
    );
  }
  await space.db.flush({ indexes: true });
};

/**
 * Mounts the foreign database into a real space, so every list is `space.db.query`:
 * mapped rows and replicated objects arrive in one result.
 */
const SpaceStory = ({ companies, employees }: StoryArgs) => {
  const [space] = useSpaces();
  const [session, setSession] = useState<Session>();
  const [annotations, setAnnotations] = useState<Annotations>();
  const [error, setError] = useState<string>();
  const runs = useRef<QueryRun<Obj.Unknown>[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!space) {
      return;
    }
    let disposed = false;
    let unmount = () => {};
    const runtime = ManagedRuntime.make(SqliteClient.layerMemory({}).pipe(Layer.orDie));
    runtime
      .runPromise(
        Effect.gen(function* () {
          const stats = yield* createFixture({ companies, employees });
          const projection = yield* makeProjection(crmMount);
          return { stats, projection };
        }),
      )
      .then(async (result) => {
        if (disposed) {
          return;
        }
        unmount = mountProjection(space.db, result.projection, { onRun: (run) => runs.current.push(run) });
        const annotations = await createAnnotations(space);
        await seedSpace(space);
        if (!disposed) {
          setAnnotations(annotations);
          setSession({ ...result, runtime });
        }
      })
      .catch((cause) => !disposed && setError(String(cause)));
    return () => {
      disposed = true;
      unmount();
      setSession(undefined);
      void runtime.dispose();
    };
  }, [space, companies, employees]);

  const runQuery = useCallback(
    <T,>(query: Query.Query<T>): Promise<QueryRun<T>> => {
      if (!session || !space) {
        return Promise.reject(new Error('Space is not ready.'));
      }
      // One at a time, so the statement the mount reports belongs to this query.
      const next = queue.current.then(async () => {
        runs.current = [];
        const objects = await space.db.query(query).run();
        const run = runs.current.at(-1);
        return {
          objects: objects as T[],
          total: run?.total ?? 0,
          sql: run?.sql ?? 'No SQL: the mount did not serve this query.',
          params: run?.params ?? [],
          plan: run?.plan ?? [],
          sqlMs: run?.sqlMs ?? 0,
          mapMs: run?.mapMs ?? 0,
          resident: run?.resident ?? 0,
        };
      });
      queue.current = next.catch(() => undefined);
      return next;
    },
    [session, space],
  );

  const loadStats = useCallback(async (): Promise<SpaceTypeStats[]> => {
    if (!session || !space) {
      return [];
    }
    const mapped = await session.runtime.runPromise(session.projection.stats());
    // A query that names no type does not reach the mount, so this counts replicated objects only.
    const replicated = new Map<string, number>();
    for (const object of await space.db.query(Query.select(Filter.everything())).run()) {
      const typename = Obj.getTypename(object) ?? 'unknown';
      replicated.set(typename, (replicated.get(typename) ?? 0) + 1);
    }
    const typenames = new Set([...mapped.map((entry) => entry.typename), ...replicated.keys()]);
    return [...typenames].map((typename) => ({
      typename,
      ...mapped.find((entry) => entry.typename === typename),
      replicated: replicated.get(typename) ?? 0,
    }));
  }, [session, space]);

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
        Creating a space and mounting {companies.toLocaleString('en-US')} companies…
      </Layout.Flex>
    );
  }

  return (
    <Layout.Flex column grow>
      <Layout.Flex classNames='p-2 text-xs text-fg-muted border-b border-separator' data-testid='orm.fixture'>
        SQLite fixture mounted into a space: {session.stats.companies.toLocaleString('en-US')} companies,{' '}
        {session.stats.employees.toLocaleString('en-US')} employees. Every list is space.db.query; stars and labels are
        kept in a tag index in the space.
      </Layout.Flex>
      <OrmBrowser runQuery={runQuery} loadStats={loadStats} annotations={annotations} />
    </Layout.Flex>
  );
};

const meta = {
  title: 'stories/stories-orm/Orm',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withRegistry],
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

/** The same browser over `space.db`: mapped rows beside objects the space replicates. */
export const Mounted: Story = {
  render: SpaceStory,
  args: { companies: 10_000, employees: 100_000 },
  decorators: [
    withClientProvider({
      types: [Organization.Organization, Person.Person, Tag.Tag, TagIndex.TagIndex],
      createIdentity: true,
      createSpace: true,
    }),
  ],
};
