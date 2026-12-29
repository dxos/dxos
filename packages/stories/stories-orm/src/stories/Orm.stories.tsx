//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import type * as Scope from 'effect/Scope';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Annotation, Scope as EchoScope, Filter, Obj, Query, Ref, Relation, Tag, Type } from '@dxos/echo';
import { type Mount, Projection, ProjectionMount } from '@dxos/echo-orm';
import {
  type FixtureSize,
  type GitHubSize,
  type OpenAlexSize,
  OrderItem,
  Product,
  Order as SalesOrder,
  makeGitHubService,
} from '@dxos/echo-orm/testing';
import { StaticRefResolver } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';
import { AccessToken, Connection } from '@dxos/link';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as SchemaDiagram from '@dxos/plugin-explorer/SchemaDiagram';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as GitHubMount from '@dxos/plugin-github/GitHubMount';
import * as GitHubPlugin from '@dxos/plugin-github/GitHubPlugin';
import { translations as gitHubTranslations } from '@dxos/plugin-github/translations';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as Publication from '@dxos/plugin-openalex/Publication';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';
import * as OrmPlugin from '@dxos/plugin-orm/OrmPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { requirePublicKey } from '@dxos/protocols/buf';
import { type Space, useSpace, useSpaces } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';
import { useClientStory, withClientProvider, withMultiClientProvider } from '@dxos/react-client/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { Loading, withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { TagIndex, Text } from '@dxos/schema';
import { Event, HasSubject, Issue, Organization, Person, Repo } from '@dxos/types';

import {
  type Annotations,
  type Label,
  type Notes,
  OrmBrowser,
  type RecordList,
  type RunQuery,
  type SpaceTypeStats,
  StatusRow,
} from '../components/OrmBrowser/index.ts';
import { PublicationSearch } from '../components/PublicationSearch/index.ts';
import { isRelationTo, makeAddressResolver, withLatencies } from '../orm/index.ts';
import { MAX_AUTHORS, MAX_ORGANIZATIONS } from '../search/index.ts';
import {
  ConnectionsPanel,
  SourceLayout,
  type Sources,
  authorsOf,
  countRows,
  gitHub,
  mounts,
  openAlex,
  openSources,
  seedSpace,
  worksOf,
} from '../testing/index.ts';

type LatencyArgs = {
  /** Milliseconds each request to a source takes on top of its own time. */
  latency: number;
};

type StoryArgs = Required<Omit<FixtureSize, 'seed'>> & LatencyArgs;

type Session = Sources & { projection: Projection.Projection };

const formatCount = (value: number) => value.toLocaleString('en-US');

/** Read from the server's environment, so the key is in no story argument and no URL. */
const OPENALEX_API_KEY = import.meta.env.VITE_OPENALEX_API_KEY || undefined;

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

/** Holds what `open` makes until the story unmounts or `open` changes, and then closes its scope. */
const useScoped = <A, E>(open: Effect.Effect<A, E, Scope.Scope> | undefined): { value?: A; error?: string } => {
  const [state, setState] = useState<{ value?: A; error?: string }>({});
  useEffect(() => {
    if (!open) {
      return;
    }
    const fiber = Effect.runFork(
      open.pipe(
        Effect.tap((value) => Effect.sync(() => setState({ value }))),
        Effect.andThen(Effect.never),
        Effect.scoped,
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            if (!Cause.hasInterruptsOnly(cause)) {
              setState({ error: String(Cause.squash(cause)) });
            }
          }),
        ),
      ),
    );
    return () => {
      setState({});
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [open]);
  return state;
};

/** Leads its row, which cuts a long text short at the end. */
const LatencyStatus = ({ latency }: LatencyArgs) => <span data-testid='orm.latency'>latency {latency} ms</span>;

type StatusProps = {
  error?: string;
  progress: string;
};

/** Stands in for the browser until the databases are ready. */
const Status = ({ error, progress }: StatusProps) => (
  <Layout.Flex center classNames='size-full text-fg-muted' role={error ? 'alert' : 'status'}>
    {error ?? progress}
  </Layout.Flex>
);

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

type OpenAlexStoryProps = LatencyArgs & {
  /** The rows of a service in the page; the public service answers when absent. */
  fixture?: OpenAlexSize;
};

/** Long enough that typing a word costs the public service, which allows few requests, one of them. */
const LIVE_DEBOUNCE_MS = 500;

const PUBLICATIONS: RecordList = {
  title: 'Publications',
  none: 'No publications.',
  query: { by: 'people', of: worksOf },
  starrable: true,
  pdfOf: (object) => (Obj.instanceOf(Publication.Publication, object) ? object.pdf : undefined),
  describe: (object) =>
    Obj.instanceOf(Publication.Publication, object)
      ? {
          label: object.title ?? object.id,
          details: [String(object.year), `${formatCount(object.citations)} citations`],
        }
      : undefined,
};

/**
 * Browses the institutions, authors and works of a web API, which are read-only. The space holds the stars and labels
 * alone: the queries go to the API by itself, so none waits for the space.
 */
const OpenAlexStory = ({ fixture, latency }: OpenAlexStoryProps) => {
  const [space] = useSpaces();
  const open = useMemo(
    () =>
      space &&
      Effect.gen(function* () {
        yield* Effect.promise(() => space.waitUntilReady());
        const { adapters, ids } = yield* openAlex(fixture, OPENALEX_API_KEY);
        const refResolver = new StaticRefResolver()
          .addSchema(Organization.Organization)
          .addSchema(Person.Person)
          .addSchema(Publication.Publication);
        const projection = yield* Projection.make({
          mounts: [OpenAlexMount.mount],
          adapters: withLatencies(adapters, latency),
          ids,
          refResolver,
        });
        return { projection, annotations: yield* Effect.promise(() => createAnnotations(space)) };
      }),
    [space, fixture, latency],
  );
  const { value: session, error } = useScoped(open);

  const runQuery = useCallback<RunQuery>(
    (query, request, signal) =>
      session
        ? EffectEx.runPromise(session.projection.run(query.ast, request), { signal })
        : Promise.reject(new Error('Service is not ready.')),
    [session],
  );

  if (!session) {
    return <Status error={error} progress='Opening OpenAlex…' />;
  }

  return (
    <Panel.Root>
      <Panel.Body>
        <OrmBrowser
          runQuery={runQuery}
          annotations={session.annotations}
          title={`OpenAlex · ${fixture ? 'fixture' : 'live'}`}
          peopleOf={authorsOf}
          records={PUBLICATIONS}
          engine='API'
          searchDebounceMs={fixture ? undefined : LIVE_DEBOUNCE_MS}
        />
      </Panel.Body>
      <Panel.Footer classNames='border-t border-separator'>
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> ·{' '}
          {fixture
            ? `A web API with the query syntax of OpenAlex, answered in this page: ${formatCount(fixture.institutions)} institutions, ${formatCount(fixture.authors)} authors and ${formatCount(fixture.works)} works.`
            : 'api.openalex.org, read from this page with no API key: up to 200 rows of each list, and about 1,000 requests a day.'}
        </StatusRow>
      </Panel.Footer>
    </Panel.Root>
  );
};

const FIXTURE_EXAMPLES = ['steel year:>2015', 'citations:>90 year:2000..2010', 'author:an', 'org:group', 'has:star'];
const LIVE_EXAMPLES = [
  'attention author:"Ashish Vaswani"',
  'organization:deepmind year:>2022',
  'citations:>10000 year:2017..2020',
  'has:star',
];

/**
 * Searches the works of the same web API from one box of words and predicates. The space holds the stars alone, which
 * `has:star` reads.
 */
const PublicationsStory = ({ fixture, latency }: OpenAlexStoryProps) => {
  const [space] = useSpaces();
  const open = useMemo(
    () =>
      space &&
      Effect.gen(function* () {
        yield* Effect.promise(() => space.waitUntilReady());
        const { adapters, ids } = yield* openAlex(fixture, OPENALEX_API_KEY);
        const refResolver = new StaticRefResolver()
          .addSchema(Organization.Organization)
          .addSchema(Person.Person)
          .addSchema(Publication.Publication);
        const projection = yield* Projection.make({
          mounts: [OpenAlexMount.mount],
          adapters: withLatencies(adapters, latency),
          ids,
          refResolver,
        });
        return { projection, annotations: yield* Effect.promise(() => createAnnotations(space)) };
      }),
    [space, fixture, latency],
  );
  const { value: session, error } = useScoped(open);
  if (!session) {
    return <Status error={error} progress='Opening OpenAlex…' />;
  }

  return (
    <Panel.Root>
      <Panel.Body>
        <PublicationSearch
          projection={session.projection}
          annotations={session.annotations}
          examples={fixture ? FIXTURE_EXAMPLES : LIVE_EXAMPLES}
          debounceMs={fixture ? undefined : LIVE_DEBOUNCE_MS}
        />
      </Panel.Body>
      <Panel.Footer classNames='border-t border-separator'>
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> ·{' '}
          {fixture
            ? `A web API with the query syntax of OpenAlex, answered in this page: ${formatCount(fixture.institutions)} institutions, ${formatCount(fixture.authors)} authors and ${formatCount(fixture.works)} works.`
            : 'api.openalex.org, read from this page with no API key: up to 200 rows of a search.'}{' '}
          author: and organization: stand for at most {MAX_AUTHORS} authors; organization: reads an author's first
          institution, of at most {MAX_ORGANIZATIONS}.
        </StatusRow>
      </Panel.Footer>
    </Panel.Root>
  );
};

const PublicationsFixtureStory = ({ institutions, authors, works, latency }: OpenAlexSize & LatencyArgs) => {
  const fixture = useMemo(() => ({ institutions, authors, works }), [institutions, authors, works]);
  return <PublicationsStory fixture={fixture} latency={latency} />;
};

const OpenAlexFixtureStory = ({ institutions, authors, works, latency }: OpenAlexSize & LatencyArgs) => {
  const fixture = useMemo(() => ({ institutions, authors, works }), [institutions, authors, works]);
  return <OpenAlexStory fixture={fixture} latency={latency} />;
};

const LABELS: Omit<Label, 'uri'>[] = [
  { label: 'Customer', hue: 'emerald' },
  { label: 'Partner', hue: 'sky' },
  { label: 'Lead', hue: 'violet' },
];

/** Completes once the space holds `count` objects of the filter, whichever peer made them. */
const whenHeld = <T extends Obj.Unknown>(space: Space, filter: Filter.Filter<T>, count: number): Effect.Effect<void> =>
  Effect.callback((resume) => {
    const unsubscribe = space.db.query(filter).subscribe(
      ({ results }) => {
        if (results.length >= count) {
          resume(Effect.void);
        }
      },
      { fire: true },
    );
    return Effect.sync(unsubscribe);
  });

/**
 * Waits for what the host's `createAnnotations` made: a peer that did not find it yet would make its own, and
 * neither peer would see the other's stars.
 */
const awaitAnnotations = (space: Space): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* whenHeld(space, Filter.type(TagIndex.TagIndex), 1);
    // The labels and the starred tag.
    yield* whenHeld(space, Filter.type(Tag.Tag), LABELS.length + 1);
  });

/**
 * Creates what stars and labels on mapped rows need: the canonical starred tag, some user labels,
 * and the tag index that records which row carries which. All three are replicated objects.
 */
const createAnnotations = async (space: Space): Promise<Annotations> => {
  // A peer that joins uses the index the space already has, so stars are shared.
  const [existing] = await space.db.query(Filter.type(TagIndex.TagIndex)).run();
  const index = existing ?? space.db.add(TagIndex.make());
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

type SchemaArgs = {
  /** What is mounted: the two databases of the other stories, or the web API. */
  source: 'databases' | 'openalex';
};

/** The types the fixture mounts feed, which a space need not have registered before. */
const MOUNTABLE_TYPES = [
  Organization.Organization,
  Person.Person,
  SalesOrder,
  Product,
  OrderItem,
  Publication.Publication,
];

const ALL_TYPES = Query.select(Filter.type(Type.Type)).from(EchoScope.space(), EchoScope.registry());

type SchemaSession = {
  before: Type.AnyEntity[];
  after: Type.AnyEntity[];
  mounts: Mount.Mount[];
};

/** Reads the types of a space, mounts the source with the types it brings, and reads them again. */
const openSchemaSession = (space: Space, source: SchemaArgs['source']) =>
  Effect.gen(function* () {
    yield* Effect.promise(() => space.waitUntilReady());
    const readTypes = Effect.promise(() => space.db.query(ALL_TYPES).run());
    const before = yield* readTypes;

    const mounted = source === 'openalex' ? [OpenAlexMount.mount] : mounts;
    const { adapters, ids } =
      source === 'openalex'
        ? yield* openAlex({ institutions: 10, authors: 100, works: 100 })
        : yield* openSources({ organizations: 10, contacts: 100, orders: 100, products: 10 });
    const known = new Set(before.map((type) => Type.getTypename(type)));
    const fed = badgesOf(mounted);
    const brought = MOUNTABLE_TYPES.filter((type) => {
      const typename = Type.getTypename(type);
      return typename in fed && !known.has(typename);
    });
    // A mount registers no types itself, and a row whose type is unknown cannot be read.
    const { registry } = space.db.graph;
    yield* Effect.acquireRelease(
      Effect.sync(() => registry.add(brought)),
      () => Effect.sync(() => brought.forEach((type) => registry.remove(type.id))),
    );
    const refResolver = space.db.graph.createRefResolver({ context: { space: space.id } });
    const projection = yield* Projection.make({ mounts: mounted, adapters, ids, refResolver, spaceId: space.id });
    yield* ProjectionMount.mount(space.db, projection);

    return { before, after: yield* readTypes, mounts: mounted } satisfies SchemaSession;
  });

/** The names of the mounts that feed each type, by typename. */
const badgesOf = (mounted: readonly Mount.Mount[]): Record<string, string> => {
  const badges: Record<string, string> = {};
  for (const { name, label = name, types } of mounted) {
    for (const { typename } of types) {
      badges[typename] = typename in badges ? `${badges[typename]}, ${label}` : label;
    }
  }
  return badges;
};

/** Leaves out the types ECHO keeps for itself; a mounted type need not be marked as the user's own. */
const isShown = (type: Type.AnyEntity, badges: Record<string, string>) =>
  Type.getTypename(type) in badges || Annotation.UserType.get(Type.getSchema(type)).pipe(Option.isSome);

/** The types of one space, before and after foreign sources are mounted into it. */
const SchemaStory = ({ source }: SchemaArgs) => {
  const [space] = useSpaces();
  const open = useMemo(() => space && openSchemaSession(space, source), [space, source]);
  const { value: session, error } = useScoped(open);
  const columns = useMemo(() => {
    if (!session) {
      return undefined;
    }
    const badges = badgesOf(session.mounts);
    return [
      { title: 'Before', types: session.before.filter((type) => isShown(type, badges)) },
      { title: 'After', types: session.after.filter((type) => isShown(type, badges)), badges },
    ];
  }, [session]);

  if (!columns) {
    return <Status error={error} progress='Creating a space and mounting the source…' />;
  }

  return (
    <Layout.Grid cols={2} classNames='size-full divide-x divide-separator'>
      {columns.map(({ title, types, badges }) => (
        <Panel.Root key={title} data-testid={`orm.schema.${title.toLowerCase()}`}>
          <Panel.Header>
            <Toolbar.Root>
              <Toolbar.Text>{title}</Toolbar.Text>
            </Toolbar.Root>
          </Panel.Header>
          <Panel.Body>
            <SchemaDiagram.Root classNames='h-full' types={types} badges={badges} />
          </Panel.Body>
        </Panel.Root>
      ))}
    </Layout.Grid>
  );
};

type ColumnsOptions = {
  mounted: readonly Mount.Mount[];
  types: Type.AnyEntity[];
  latency: number;
};

/** Mounts sources into a space, and gives what the column browser reads them from. */
const openColumns = <E,>(
  space: Space,
  connect: Effect.Effect<Pick<OpenAlexMount.Connection, 'adapters' | 'ids'>, E, Scope.Scope>,
  { mounted, types, latency }: ColumnsOptions,
) =>
  Effect.gen(function* () {
    yield* Effect.promise(() => space.waitUntilReady());
    const { adapters, ids } = yield* connect;
    const refResolver = space.db.graph.createRefResolver({ context: { space: space.id } });
    const projection = yield* Projection.make({
      mounts: mounted,
      adapters: withLatencies(adapters, latency),
      ids,
      refResolver,
      spaceId: space.id,
    });
    yield* ProjectionMount.mount(space.db, projection);
    return ColumnBrowser.createDatabaseSource(space.db, types, {
      resolveAddresses: makeAddressResolver(mounted, space.id),
    });
  });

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

/** As many as OpenAlex sends in one answer with one more to tell that there are more, since the public one counts requests. */
const OPENALEX_LIMIT = 100;

/** Browses institutions, authors and works of a web API in the same columns. */
const OpenAlexColumnsStory = ({ fixture, latency }: OpenAlexStoryProps) => {
  const [space] = useSpaces();
  const open = useMemo(
    () =>
      space &&
      openColumns(space, openAlex(fixture, OPENALEX_API_KEY), {
        mounted: [OpenAlexMount.mount],
        types: OpenAlexMount.types,
        latency,
      }),
    [space, fixture, latency],
  );
  const { value: source, error } = useScoped(open);
  if (!source) {
    return <Status error={error} progress='Opening OpenAlex…' />;
  }

  return (
    <SourceLayout
      source={source}
      types={OpenAlexMount.types}
      typename={ORGANIZATION}
      limit={OPENALEX_LIMIT}
      searchDebounceMs={fixture ? undefined : LIVE_DEBOUNCE_MS}
      status={
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> ·{' '}
          {fixture
            ? `A web API with the query syntax of OpenAlex, answered in this page: ${formatCount(fixture.institutions)} institutions, ${formatCount(fixture.authors)} authors and ${formatCount(fixture.works)} works.`
            : 'api.openalex.org, mounted into a space.'}
        </StatusRow>
      }
    />
  );
};

const OpenAlexColumnsFixtureStory = ({ institutions, authors, works, latency }: OpenAlexSize & LatencyArgs) => {
  const fixture = useMemo(() => ({ institutions, authors, works }), [institutions, authors, works]);
  return <OpenAlexColumnsStory fixture={fixture} latency={latency} />;
};

/** As many as GitHub sends in one answer. */
const GITHUB_LIMIT = 100;

/** Browses repositories, issues, pull requests, users and organizations of a GitHub in the page, in the same columns. */
const GitHubColumnsStory = ({ orgs, users, repositories, issues, latency }: GitHubSize & LatencyArgs) => {
  const [space] = useSpaces();
  const open = useMemo(
    () =>
      space &&
      openColumns(space, gitHub({ orgs, users, repositories, issues }), {
        mounted: [GitHubMount.mount],
        types: GitHubMount.types,
        latency,
      }),
    [space, orgs, users, repositories, issues, latency],
  );
  const { value: source, error } = useScoped(open);
  if (!source) {
    return <Status error={error} progress='Opening GitHub…' />;
  }

  return (
    <SourceLayout
      source={source}
      types={GitHubMount.types}
      typename={REPO}
      limit={GITHUB_LIMIT}
      status={
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> · A web API with the query syntax of GitHub, answered in this page:{' '}
          {formatCount(orgs)} organizations, {formatCount(users)} users, {formatCount(repositories)} repositories and{' '}
          {formatCount(issues)} issues and pull requests.
        </StatusRow>
      }
    />
  );
};

/** Rows of the GitHub in the page, which takes the requests of the public service and uses no network. */
const GITHUB_PLUGIN_FIXTURE = { orgs: 6, users: 40, repositories: 120, issues: 1_500 };

/** Names no account: the service of the page answers to it alone, which shows the mount sends it. */
const PLACEHOLDER_TOKEN = 'not-a-real-token';

/**
 * The space's connections beside plugin-explorer's views of it: adding a GitHub connection mounts GitHub into the
 * space, and deleting it takes GitHub out.
 */
const GitHubPluginStory = () => {
  const [space] = useSpaces();
  const mounted = Hooks.useOptionalAtomCapability(OrmCapabilities.Mounted) ?? [];
  const db = space?.db;
  const source = useMemo(() => db && ColumnBrowser.createDatabaseSource(db, GitHubMount.types), [db]);
  // The Connections settings add the same objects after an OAuth flow.
  const handleAdd = useCallback(() => {
    const accessToken = Obj.make(AccessToken.AccessToken, { source: 'github.com', token: PLACEHOLDER_TOKEN });
    db?.add(
      Obj.make(Connection.Connection, {
        name: 'GitHub',
        connectorId: GitHubMount.CONNECTOR_ID,
        accessToken: Ref.make(accessToken),
      }),
    );
  }, [db]);
  if (!space || !db || !source) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <SourceLayout
      source={source}
      types={GitHubMount.types}
      typename={REPO}
      aside={
        <ConnectionsPanel
          db={db}
          connectorId={GitHubMount.CONNECTOR_ID}
          mounted={mounted.some(({ spaceId }) => spaceId === space.id)}
          onAdd={handleAdd}
          data-testid='github.mounted'
        />
      }
    />
  );
};

const REPO = Type.getTypename(Repo.Repo);
const ISSUE = Type.getTypename(Issue.Issue);
const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);

const COLUMN_TIMEOUT = { timeout: 30_000 };

/** The columns on screen, for a `play`. */
const drive = (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const columnAt = (index: number) => canvas.getAllByTestId('column-browser.column')[index];

  /** Waits for a column to show `source` and list something of the type, and gives its first card. */
  const findCard = async (index: number, source: string, type: string) => {
    await waitFor(() => expect(columnAt(index)?.dataset.source).toBe(source), COLUMN_TIMEOUT);
    const [card] = await within(columnAt(index)).findAllByTestId('object-card', undefined, COLUMN_TIMEOUT);
    // A column of one type names it in its header, and its cards do not.
    await expect(columnAt(index)).toHaveTextContent(type);
    return card;
  };

  const pick = async (index: number, option: RegExp) => {
    await waitFor(() => expect(columnAt(index)).toBeDefined(), COLUMN_TIMEOUT);
    await userEvent.click(within(columnAt(index)).getByTestId('column-browser.type'));
    await userEvent.click(await within(document.body).findByRole('option', { name: option }, COLUMN_TIMEOUT));
  };

  const clickRef = async (card: HTMLElement, path: string) => {
    const row = within(card)
      .getAllByTestId('object-card.ref')
      .find((row) => row.dataset.path === path);
    if (!row) {
      throw new Error(`Card has no ref row: ${path}`);
    }
    await userEvent.click(row);
  };

  return { findCard, pick, clickRef };
};

const meta = {
  title: 'stories/stories-orm/Orm',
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

/** The space of the OpenAlex stories, which keeps stars and labels. */
const withAnnotationsSpace = withClientProvider({
  types: [Tag.Tag, TagIndex.TagIndex],
  createIdentity: true,
  createSpace: true,
});

/**
 * The same browser over the public OpenAlex: its institutions, their authors and the authors' works, called from the
 * page with no API key. Out of the test runs, which must not depend on the network nor spend the service's daily budget.
 */
export const OpenAlex: StoryObj<LatencyArgs> = {
  name: 'OpenAlex',
  tags: ['!test'],
  render: (args) => <OpenAlexStory {...args} />,
  args: { latency: 0 },
  decorators: [withAnnotationsSpace],
};

/** The same adapter over a service in the page, which holds generated rows and uses no network. */
export const OpenAlexFixture: StoryObj<OpenAlexSize & LatencyArgs> = {
  name: 'OpenAlex (fixture)',
  render: OpenAlexFixtureStory,
  // Every tenth author has no institution, so a count that ten divides would leave some without people.
  args: { institutions: 333, authors: 10_000, works: 10_000, latency: 250 },
  decorators: [withAnnotationsSpace],
};

/** One box of words and predicates over the works of the service in the page; a star set here is found by `has:star`. */
export const Publications: StoryObj<OpenAlexSize & LatencyArgs> = {
  render: PublicationsFixtureStory,
  args: { institutions: 333, authors: 10_000, works: 10_000, latency: 100 },
  decorators: [withAnnotationsSpace],
};

/** The same search over the public OpenAlex; out of the test runs, as the OpenAlex story is. */
export const PublicationsLive: StoryObj<LatencyArgs> = {
  name: 'Publications (live)',
  tags: ['!test'],
  render: (args) => <PublicationsStory {...args} />,
  args: { latency: 0 },
  decorators: [withAnnotationsSpace],
};

/**
 * The types of a space as a diagram, before and after foreign sources are mounted into it. A badge names the mount that
 * feeds a type, whether the space had the type already or the mount brought it.
 */
export const Schema: StoryObj<SchemaArgs> = {
  render: SchemaStory,
  args: { source: 'databases' },
  argTypes: {
    source: { control: { type: 'inline-radio' }, options: ['databases', 'openalex'] },
  },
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

/** The column browser over the service in the page: an institution, its authors, and the works of one of them. */
export const BrowserOpenAlex: StoryObj<OpenAlexSize & LatencyArgs> = {
  name: 'Browser (OpenAlex)',
  render: OpenAlexColumnsFixtureStory,
  args: { institutions: 333, authors: 10_000, works: 10_000, latency: 250 },
  decorators: [withClientProvider({ types: OpenAlexMount.types, createIdentity: true, createSpace: true })],
  play: async ({ canvasElement }) => {
    const { findCard, pick, clickRef } = drive(canvasElement);
    await userEvent.click(await findCard(0, `type:${ORGANIZATION}`, 'Organization'));
    await userEvent.click(await findCard(1, `incoming:${PERSON}#organization`, 'Person'));
    await pick(2, /Publication via Authors/);
    await clickRef(
      await findCard(2, `incoming:${Type.getTypename(Publication.Publication)}#authors`, 'Publication'),
      'authors',
    );
    await findCard(3, 'ref:authors', 'Person');
  },
};

/** The same columns over the public OpenAlex; out of the test runs, as the OpenAlex story is. */
export const BrowserOpenAlexLive: StoryObj<LatencyArgs> = {
  name: 'Browser (OpenAlex, live)',
  tags: ['!test'],
  render: (args) => <OpenAlexColumnsStory {...args} />,
  args: { latency: 0 },
  decorators: [withClientProvider({ types: OpenAlexMount.types, createIdentity: true, createSpace: true })],
};

/** The column browser over a GitHub in the page: a repository of the account, its issues, and the repository again. */
export const BrowserGitHub: StoryObj<GitHubSize & LatencyArgs> = {
  name: 'Browser (GitHub)',
  render: GitHubColumnsStory,
  args: { orgs: 6, users: 40, repositories: 120, issues: 1_500, latency: 250 },
  decorators: [withClientProvider({ types: GitHubMount.types, createIdentity: true, createSpace: true })],
  play: async ({ canvasElement }) => {
    const { findCard, pick, clickRef } = drive(canvasElement);
    await userEvent.click(await findCard(0, `type:${REPO}`, 'Repo'));
    await pick(1, /Issue via Repository/);
    await clickRef(await findCard(1, `incoming:${ISSUE}#repository`, 'Issue'), 'repository');
    await findCard(2, 'ref:repository', 'Repo');
  },
};

/** A connection attaches the mount and deleting it detaches it, over a recorded GitHub in the page. */
export const PluginGitHub: StoryObj = {
  name: 'Plugin (GitHub)',
  render: GitHubPluginStory,
  decorators: [
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [...GitHubMount.types, Connection.Connection, AccessToken.AccessToken, Tag.Tag, TagIndex.TagIndex],
          onClientInitialized: ({ client }) => initializeIdentity(client),
        }),
        GitHubPlugin.make({
          fetch: makeGitHubService(GITHUB_PLUGIN_FIXTURE, { token: PLACEHOLDER_TOKEN }).fetch,
        }),
        OrmPlugin.make(),
      ],
    }),
  ],
  parameters: {
    translations: [...gitHubTranslations, ...explorerTranslations],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { findCard } = drive(canvasElement);
    const cards = () => canvasElement.querySelectorAll('[data-testid="object-card"]');
    const status = await canvas.findByTestId('github.mounted', undefined, COLUMN_TIMEOUT);
    await expect(status).toHaveTextContent('Not mounted');
    await expect(cards()).toHaveLength(0);

    await userEvent.click(await canvas.findByRole('button', { name: 'Add connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Mounted into the space'), COLUMN_TIMEOUT);
    // The first column is the repositories of the account, which the service answers only to the token.
    await userEvent.click(await findCard(0, `type:${REPO}`, 'Repo'));
    // A repository's owner is a row of GitHub too, which the browser reads by its address.
    await waitFor(() => expect(canvas.getAllByTestId('column-browser.column')).toHaveLength(2));

    // A type's box of the schema opens the browser at that type.
    await userEvent.click(canvas.getByTestId('source-layout.tab.schema'));
    const buttons = await canvas.findAllByTestId('schema-diagram.browse', undefined, COLUMN_TIMEOUT);
    const [issue] = buttons.filter((button) => button.closest(`[data-typename="${ISSUE}"]`));
    await userEvent.click(issue);
    await expect(canvas.getByTestId('source-layout.tab.browser')).toHaveAttribute('aria-selected', 'true');
    await findCard(0, `type:${ISSUE}`, 'Issue');

    await userEvent.click(await canvas.findByRole('button', { name: 'Delete connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Not mounted'), COLUMN_TIMEOUT);
    await waitFor(() => expect(cards()).toHaveLength(0), COLUMN_TIMEOUT);
  },
};
