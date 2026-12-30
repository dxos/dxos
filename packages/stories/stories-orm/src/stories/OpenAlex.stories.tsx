//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Obj, Tag, Type } from '@dxos/echo';
import { Projection } from '@dxos/echo-orm';
import { type OpenAlexSize, makeOpenAlexService } from '@dxos/echo-orm/testing';
import { StaticRefResolver } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import { AccessToken, Connection } from '@dxos/link';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as OpenAlexConnection from '@dxos/plugin-openalex/OpenAlexConnection';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as OpenAlexPlugin from '@dxos/plugin-openalex/OpenAlexPlugin';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { translations as openAlexTranslations } from '@dxos/plugin-openalex/translations';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';
import * as OrmPlugin from '@dxos/plugin-orm/OrmPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { withClientProvider } from '@dxos/react-client/testing';
import { createDatabaseSource } from '@dxos/react-ui-explorer';
import { SourceLayout } from '@dxos/react-ui-explorer/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import * as Panel from '@dxos/react-ui/Panel';
import { Loading, withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { TagIndex } from '@dxos/schema';
import { Event, Organization, Person, Repo } from '@dxos/types';

import { OrmBrowser, type RecordList, type RunQuery, StatusRow } from '../components/OrmBrowser/index.ts';
import { PublicationSearch } from '../components/PublicationSearch/index.ts';
import { withLatencies } from '../orm/index.ts';
import { MAX_AUTHORS, MAX_ORGANIZATIONS } from '../search/index.ts';
import { ConnectionsPanel, authorsOf, openAlex, worksOf } from '../testing/index.ts';
import {
  type LatencyArgs,
  LatencyStatus,
  type SchemaSource,
  SchemaStory,
  Status,
  createAnnotations,
  drive,
  formatCount,
  openColumns,
  useScoped,
} from './common.tsx';

/** Read from the server's environment, so the key is in no story argument and no URL. */
const OPENALEX_API_KEY = import.meta.env.VITE_OPENALEX_API_KEY || undefined;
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
/**
 * The space's connections beside plugin-explorer's views of it: adding an OpenAlex connection mounts the catalog into
 * the space, and deleting it takes the catalog out.
 */
const PluginStory = () => {
  const [space] = useSpaces();
  const mounted = Hooks.useOptionalAtomCapability(OrmCapabilities.Mounted) ?? [];
  const db = space?.db;
  const source = useMemo(() => db && createDatabaseSource(db, OpenAlexMount.types), [db]);
  const handleAdd = useCallback(() => {
    db?.add(OpenAlexConnection.make().connection);
  }, [db]);
  if (!space || !db || !source) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <SourceLayout
      source={source}
      types={OpenAlexMount.types}
      typename={ORGANIZATION}
      aside={
        <ConnectionsPanel
          db={db}
          connectorId={OpenAlexConnection.CONNECTOR_ID}
          mounted={mounted.some(({ spaceId }) => spaceId === space.id)}
          onAdd={handleAdd}
          data-testid='openalex.mounted'
        />
      }
    />
  );
};

/** Rows of the OpenAlex of the plugin story, which takes the requests of the public service and uses no network. */
const PLUGIN_FIXTURE = { institutions: 33, authors: 330, works: 1_000 };

const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);

/** The web API in the page, small: the schema shows types and no rows. */
const SCHEMA_SOURCE: SchemaSource<Effect.Error<ReturnType<typeof openAlex>>> = {
  mounts: [OpenAlexMount.mount],
  types: OpenAlexMount.types,
  connect: openAlex({ institutions: 10, authors: 100, works: 100 }),
};

const meta = {
  title: 'stories/stories-orm/OpenAlex',
  render: OpenAlexFixtureStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withRegistry],
  parameters: {
    layout: 'fullscreen',
    translations: [...searchTranslations, ...formTranslations, ...explorerTranslations],
  },
  argTypes: {
    latency: { control: { type: 'range', min: 0, max: 2_000, step: 50 } },
  },
} satisfies Meta<OpenAlexSize & LatencyArgs>;

export default meta;

/** The space of the OpenAlex stories, which keeps stars and labels. */
const withAnnotationsSpace = withClientProvider({
  types: [Tag.Tag, TagIndex.TagIndex],
  createIdentity: true,
  createSpace: true,
});

/** The same adapter over a service in the page, which holds generated rows and uses no network. */
export const Default: StoryObj<OpenAlexSize & LatencyArgs> = {
  // Every tenth author has no institution, so a count that ten divides would leave some without people.
  args: { institutions: 333, authors: 10_000, works: 10_000, latency: 250 },
  decorators: [withAnnotationsSpace],
};

/**
 * The same browser over the public OpenAlex: its institutions, their authors and the authors' works, called from the
 * page with no API key. Out of the test runs, which must not depend on the network nor spend the service's daily budget.
 */
export const Live: StoryObj<LatencyArgs> = {
  tags: ['!test'],
  render: (args) => <OpenAlexStory {...args} />,
  args: { latency: 0 },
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
 * The types of a space as a diagram, before and after OpenAlex is mounted into it. A badge names the mount that feeds a
 * type, whether the space had the type already or the mount brought it.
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

/** The column browser over the service in the page: an institution, its authors, and the works of one of them. */
export const Browser: StoryObj<OpenAlexSize & LatencyArgs> = {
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
export const BrowserLive: StoryObj<LatencyArgs> = {
  name: 'Browser (live)',
  tags: ['!test'],
  render: (args) => <OpenAlexColumnsStory {...args} />,
  args: { latency: 0 },
  decorators: [withClientProvider({ types: OpenAlexMount.types, createIdentity: true, createSpace: true })],
};
/** A connection attaches the mount and deleting it detaches it, over a recorded OpenAlex in the page. */
export const Plugin: StoryObj = {
  render: PluginStory,
  decorators: [
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [...OpenAlexMount.types, Connection.Connection, AccessToken.AccessToken, Tag.Tag, TagIndex.TagIndex],
          onClientInitialized: ({ client }) => initializeIdentity(client),
        }),
        OpenAlexPlugin.make({ fetch: makeOpenAlexService(PLUGIN_FIXTURE).fetch }),
        OrmPlugin.make(),
      ],
    }),
  ],
  parameters: {
    translations: [...openAlexTranslations, ...explorerTranslations],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = () => canvasElement.querySelectorAll('[data-testid="object-card"]');
    const status = await canvas.findByTestId('openalex.mounted', undefined, { timeout: 30_000 });
    await expect(status).toHaveTextContent('Not mounted');
    await expect(cards()).toHaveLength(0);

    await userEvent.click(await canvas.findByRole('button', { name: 'Add connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Mounted into the space'), { timeout: 30_000 });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0), { timeout: 30_000 });

    // A row of OpenAlex cannot be written to, and takes a star still.
    const [first] = await canvas.findAllByTestId('object-card');
    await userEvent.click(within(first).getByRole('button', { name: /menu/i }));
    await userEvent.click(await within(document.body).findByTestId('object-card.star'));
    await within(first).findByTestId('object-card.starred', undefined, { timeout: 30_000 });

    // An author's employer is a row of OpenAlex too, which the browser reads by its address.
    const columns = () => canvas.getAllByTestId('object-browser.column');
    const cardsOf = (column: HTMLElement) =>
      within(column).findAllByTestId('object-card', undefined, { timeout: 30_000 });
    await userEvent.click((await cardsOf(columns()[0]))[0]);
    await waitFor(() => expect(columns()).toHaveLength(2));
    await userEvent.click((await cardsOf(columns()[1]))[0]);
    await waitFor(() => expect(columns()).toHaveLength(3));
    await expect(columns()[2]).toHaveAttribute('data-source', 'ref:organization');
    await expect(await cardsOf(columns()[2])).toHaveLength(1);
    await expect(within(columns()[2]).queryByTestId('object-browser.note')).toBeNull();

    // A click on a type's box frames it.
    await userEvent.click(canvas.getByTestId('source-layout.tab.schema'));
    const boxes = await canvas.findAllByTestId('schema-browser.entity');
    const [box] = boxes.filter((element) => element.dataset.typename === ORGANIZATION);
    const { width } = box.getBoundingClientRect();
    await userEvent.click(box);
    await waitFor(() => expect(box.getBoundingClientRect().width).toBeGreaterThan(width));

    // A type's box opens the browser at that type.
    const buttons = await canvas.findAllByTestId('schema-browser.browse');
    const [person] = buttons.filter((button) => button.closest('[data-typename="org.dxos.type.person"]'));
    await userEvent.click(person);
    await expect(canvas.getByTestId('source-layout.tab.browser')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="object-browser.column"]')).toHaveAttribute(
        'data-source',
        'type:org.dxos.type.person',
      ),
    );

    await userEvent.click(await canvas.findByRole('button', { name: 'Delete connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Not mounted'), { timeout: 30_000 });
    await waitFor(() => expect(cards()).toHaveLength(0), { timeout: 30_000 });
  },
};
