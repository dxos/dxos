//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import React, { useCallback, useMemo } from 'react';
import { userEvent } from 'storybook/test';

import { Filter, Obj, Query, type Ref, Relation, Tag, Type } from '@dxos/echo';
import { Projection, ProjectionMount } from '@dxos/echo-orm';
import { type FixtureSize, OrderItem, Product, Order as SalesOrder } from '@dxos/echo-orm/testing';
import { StaticRefResolver } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import { requirePublicKey } from '@dxos/protocols/buf';
import { type Space, useSpace, useSpaces } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';
import { useClientStory, withClientProvider, withMultiClientProvider } from '@dxos/react-client/testing';
import { SourceLayout } from '@dxos/react-ui-explorer/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { TagIndex, Text } from '@dxos/schema';
import { Event, HasSubject, Organization, Person, Repo } from '@dxos/types';

import {
  type Annotations,
  type Notes,
  OrmBrowser,
  type RunQuery,
  type SpaceTypeStats,
  StatusRow,
} from '../components/OrmBrowser/index.ts';
import { isRelationTo, withLatencies } from '../orm/index.ts';
import { type Sources, countRows, mounts, openSources, seedSpace } from '../testing/index.ts';
import {
  type LatencyArgs,
  LatencyStatus,
  type SchemaSource,
  SchemaStory,
  Status,
  awaitAnnotations,
  createAnnotations,
  drive,
  formatCount,
  openColumns,
  useScoped,
} from './common.tsx';

type StoryArgs = Required<Omit<FixtureSize, 'seed'>> & LatencyArgs;

type Session = Sources & { projection: Projection.Projection };
/** Generates the foreign databases in the page and maps their rows onto ECHO types. */
const openSession = (size: FixtureSize, latency: number, refResolver: Ref.Resolver, spaceId?: SpaceId) =>
  Effect.gen(function* () {
    const opened = yield* openSources(size);
    const projection = yield* Projection.make({
      mounts,
      adapters: withLatencies(opened.adapters, latency),
      ids: opened.ids,
      refResolver,
      spaceId,
    });
    return { ...opened, projection };
  });

/** Rows in the foreign tables, counted by the story itself, with the live objects the projection holds. */
const readMappedStats = async (session: Session): Promise<SpaceTypeStats[]> => {
  const cached = session.projection.cachedCounts();
  const counts = await EffectEx.runPromise(countRows(session));
  return counts.map((count) => ({ ...count, cached: cached.get(count.typename) ?? 0 }));
};
/** Browses two foreign databases as ECHO objects, with no ECHO database, client or EDGE. */
const DefaultStory = ({ organizations, contacts, orders, products, latency }: StoryArgs) => {
  const open = useMemo(() => {
    const types = new StaticRefResolver()
      .addSchema(Organization.Organization)
      .addSchema(Person.Person)
      .addSchema(SalesOrder)
      .addSchema(Product)
      .addSchema(OrderItem);
    return openSession({ organizations, contacts, orders, products }, latency, types);
  }, [organizations, contacts, orders, products, latency]);
  const { value: session, error } = useScoped(open);

  const runQuery = useCallback<RunQuery>(
    (query, request, signal) =>
      session
        ? EffectEx.runPromise(session.projection.run(query.ast, request), { signal })
        : Promise.reject(new Error('Databases are not ready.')),
    [session],
  );
  const loadStats = useCallback(
    (): Promise<SpaceTypeStats[]> => (session ? readMappedStats(session) : Promise.resolve([])),
    [session],
  );

  if (!session) {
    return (
      <Status
        error={error}
        progress={`Generating ${formatCount(organizations)} organizations, ${formatCount(contacts)} people and ${formatCount(orders)} orders…`}
      />
    );
  }

  return (
    <Panel.Root>
      <Panel.Body>
        <OrmBrowser runQuery={runQuery} loadStats={loadStats} />
      </Panel.Body>
      <Panel.Footer classNames='border-t border-separator'>
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> · Two SQLite databases, built in {Math.round(session.elapsedMs)} ms: crm
          with {formatCount(organizations)} organizations and {formatCount(contacts)} people, sales with{' '}
          {formatCount(orders)} orders and {formatCount(products)} products.
        </StatusRow>
      </Panel.Footer>
    </Panel.Root>
  );
};
/**
 * Keeps a subject's notes as a `Text` in the space, joined to it by a `HasSubject` relation. The relation holds a
 * mapped row's address alone, so the row is not copied into the space, and a peer with the same mount finds it.
 */
const createNotes = (space: Space, presence?: Notes['presence']): Notes => ({
  presence,
  subscribe: (listener) => space.db.query(Filter.type(HasSubject.HasSubject)).subscribe(listener),
  find: async (subject) => {
    const relations = await space.db.query(Filter.type(HasSubject.HasSubject)).run();
    for (const relation of relations) {
      const source = Relation.getSource(relation);
      if (isRelationTo(relation, subject) && Obj.instanceOf(Text.Text, source)) {
        return source;
      }
    }
    return undefined;
  },
  create: (subject) => {
    const note = space.db.add(Text.make());
    space.db.add(Relation.make(HasSubject.HasSubject, { [Relation.Source]: note, [Relation.Target]: subject }));
    return note;
  },
});

type SpaceSession = Session & {
  mounted: ProjectionMount.Mounted;
  annotations: Annotations;
  notes: Notes;
};

type SpaceSessionOptions = {
  /** Off for a peer that joins a space another peer has seeded. */
  seed: boolean;
  presence?: Notes['presence'];
  latency: number;
};

const openSpaceSession = (
  space: Space,
  size: FixtureSize,
  { seed, presence, latency }: SpaceSessionOptions,
): Effect.Effect<SpaceSession, Effect.Error<ReturnType<typeof openSession>>, Scope.Scope> =>
  Effect.gen(function* () {
    // A peer that has just joined holds the space before its database has loaded.
    yield* Effect.promise(() => space.waitUntilReady());
    const session = yield* openSession(
      size,
      latency,
      space.db.graph.createRefResolver({ context: { space: space.id } }),
      space.id,
    );
    const mounted = yield* ProjectionMount.mount(space.db, session.projection);
    if (!seed) {
      yield* awaitAnnotations(space);
    }
    const annotations = yield* Effect.promise(() => createAnnotations(space));
    if (seed) {
      yield* seedSpace(space.db);
    }
    return { ...session, mounted, annotations, notes: createNotes(space, presence) };
  });

/**
 * Mounts the foreign databases into a real space, so every list is `space.db.query`:
 * mapped rows and replicated objects arrive in one result.
 */
const SpaceStory = (args: StoryArgs) => {
  const [space] = useSpaces();
  return <SpaceBrowser {...args} space={space} seed />;
};

/** One of two peers in the same space: each mounts the databases itself, and the space replicates the rest. */
const PeerStory = (args: StoryArgs) => {
  const { index, spaceId } = useClientStory();
  const space = useSpace(spaceId);
  return <SpaceBrowser {...args} space={space} seed={index === 0} />;
};

type SpaceBrowserProps = StoryArgs & { space?: Space; seed: boolean };

const SpaceBrowser = ({ space, seed, organizations, contacts, orders, products, latency }: SpaceBrowserProps) => {
  const identity = useIdentity();
  const identityKey = identity && requirePublicKey(identity.identityKey).toHex();
  const open = useMemo(
    () =>
      space && identityKey
        ? openSpaceSession(
            space,
            { organizations, contacts, orders, products },
            { seed, presence: { messenger: space, identity: { identityKey } }, latency },
          )
        : undefined,
    [space, seed, identityKey, organizations, contacts, orders, products, latency],
  );
  const { value: session, error } = useScoped(open);

  const runQuery = useCallback<RunQuery>(
    (query, request, signal) =>
      session
        ? EffectEx.runPromise(session.mounted.runPage(query, request), { signal })
        : Promise.reject(new Error('Space is not ready.')),
    [session],
  );

  const loadStats = useCallback(async (): Promise<SpaceTypeStats[]> => {
    if (!session || !space) {
      return [];
    }
    const mapped = await readMappedStats(session);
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

  if (!session) {
    return (
      <Status
        error={error}
        progress={`Creating a space and mounting ${formatCount(organizations)} organizations, ${formatCount(contacts)} people and ${formatCount(orders)} orders…`}
      />
    );
  }

  return (
    <Panel.Root>
      <Panel.Body>
        <OrmBrowser runQuery={runQuery} loadStats={loadStats} annotations={session.annotations} notes={session.notes} />
      </Panel.Body>
      <Panel.Footer classNames='border-t border-separator'>
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> · Two SQLite databases mounted into a space: crm with{' '}
          {formatCount(organizations)} organizations and {formatCount(contacts)} people, sales with{' '}
          {formatCount(orders)} orders and {formatCount(products)} products. Every list is space.db.query; stars and
          labels are kept in a tag index in the space, and notes in a document joined by a relation.
        </StatusRow>
      </Panel.Footer>
    </Panel.Root>
  );
};
const DATABASE_TYPES = [Organization.Organization, Person.Person, SalesOrder, Product, OrderItem];

/** Browses the rows of two foreign databases in columns, each of which leads on from what the one before selects. */
const ColumnsStory = ({ organizations, contacts, orders, products, latency }: StoryArgs) => {
  const [space] = useSpaces();
  const open = useMemo(
    () =>
      space &&
      openColumns(space, openSources({ organizations, contacts, orders, products }), {
        mounted: mounts,
        types: DATABASE_TYPES,
        latency,
      }),
    [space, organizations, contacts, orders, products, latency],
  );
  const { value: source, error } = useScoped(open);
  if (!source) {
    return <Status error={error} progress='Creating a space and mounting two databases…' />;
  }

  return (
    <SourceLayout
      source={source}
      types={DATABASE_TYPES}
      typename={ORGANIZATION}
      status={
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> · Two SQLite databases mounted into a space: crm with{' '}
          {formatCount(organizations)} organizations and {formatCount(contacts)} people, sales with{' '}
          {formatCount(orders)} orders and {formatCount(products)} products.
        </StatusRow>
      }
    />
  );
};
const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);

/** The two databases of the other stories, small: the schema shows types and no rows. */
const SCHEMA_SOURCE: SchemaSource<Effect.Error<ReturnType<typeof openSources>>> = {
  mounts,
  types: DATABASE_TYPES,
  connect: openSources({ organizations: 10, contacts: 100, orders: 100, products: 10 }),
};

const meta = {
  title: 'stories/stories-orm/Sql',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withRegistry],
  parameters: {
    layout: 'fullscreen',
    translations: [...searchTranslations, ...formTranslations, ...explorerTranslations],
  },
  argTypes: {
    latency: { control: { type: 'range', min: 0, max: 2_000, step: 50 } },
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { organizations: 10_000, contacts: 100_000, orders: 50_000, products: 1_000, latency: 0 },
};

export const Large: Story = {
  args: { organizations: 50_000, contacts: 500_000, orders: 250_000, products: 5_000, latency: 0 },
};

/** The same browser over `space.db`: mapped rows beside objects the space replicates. */
export const Mounted: Story = {
  render: SpaceStory,
  args: { organizations: 10_000, contacts: 100_000, orders: 50_000, products: 1_000, latency: 250 },
  decorators: [
    withClientProvider({
      types: [
        Organization.Organization,
        Person.Person,
        SalesOrder,
        Product,
        OrderItem,
        Tag.Tag,
        TagIndex.TagIndex,
        Text.Text,
        HasSubject.HasSubject,
      ],
      createIdentity: true,
      createSpace: true,
    }),
  ],
};

/**
 * Two peers in one space, side by side. Each mounts the databases itself; the notes and their relations replicate,
 * so a note added by one peer appears for the other, and both can type in it at once.
 */
export const Collaboration: Story = {
  render: PeerStory,
  args: { organizations: 1_000, contacts: 10_000, orders: 5_000, products: 200, latency: 250 },
  decorators: [
    withMultiClientProvider({
      numClients: 2,
      types: [
        Organization.Organization,
        Person.Person,
        SalesOrder,
        Product,
        OrderItem,
        Tag.Tag,
        TagIndex.TagIndex,
        Text.Text,
        HasSubject.HasSubject,
      ],
      createIdentity: true,
      createSpace: true,
    }),
  ],
};
/**
 * The types of a space as a diagram, before and after the databases are mounted into it. A badge names the mount that
 * feeds a type, whether the space had the type already or the mount brought it.
 */
export const Schema: StoryObj = {
  render: () => <SchemaStory source={SCHEMA_SOURCE} />,
  decorators: [
    withClientProvider({
      types: [Organization.Organization, Person.Person, Event.Event, Repo.Repo],
      createIdentity: true,
      createSpace: true,
    }),
  ],
};

/**
 * The column browser over both databases: a person's orders are in another database than the person, and an order's
 * items have a key of two columns.
 */
export const Browser: Story = {
  render: ColumnsStory,
  args: { organizations: 1_000, contacts: 10_000, orders: 50_000, products: 1_000, latency: 250 },
  decorators: [withClientProvider({ types: DATABASE_TYPES, createIdentity: true, createSpace: true })],
  play: async ({ canvasElement }) => {
    const { findCard, pick, clickRef } = drive(canvasElement);
    const order = Type.getTypename(SalesOrder);
    const item = Type.getTypename(OrderItem);

    await userEvent.click(await findCard(0, `type:${ORGANIZATION}`, 'Organization'));
    await userEvent.click(await findCard(1, `incoming:${PERSON}#organization`, 'Person'));
    await pick(2, /Order via Contact/);
    await userEvent.click(await findCard(2, `incoming:${order}#contact`, 'Order'));
    await pick(3, /OrderItem via Order/);
    await clickRef(await findCard(3, `incoming:${item}#order`, 'OrderItem'), 'product');
    await findCard(4, 'ref:product', 'Product');
  },
};
