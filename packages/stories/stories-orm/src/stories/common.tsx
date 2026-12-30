//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import type * as Scope from 'effect/Scope';
import React, { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Annotation, Scope as EchoScope, Filter, Obj, Query, Tag, Type } from '@dxos/echo';
import { type Mount, Projection, ProjectionMount } from '@dxos/echo-orm';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as SchemaDiagram from '@dxos/plugin-explorer/SchemaDiagram';
import type * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import { type Space, useSpaces } from '@dxos/react-client/echo';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { TagIndex } from '@dxos/schema';

import { type Annotations, type Label } from '../components/OrmBrowser/index.ts';
import { makeAddressResolver, withLatencies } from '../orm/index.ts';

export type LatencyArgs = {
  /** Milliseconds each request to a source takes on top of its own time. */
  latency: number;
};

export const formatCount = (value: number) => value.toLocaleString('en-US');

/** Holds what `open` makes until the story unmounts or `open` changes, and then closes its scope. */
export const useScoped = <A, E>(open: Effect.Effect<A, E, Scope.Scope> | undefined): { value?: A; error?: string } => {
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
export const LatencyStatus = ({ latency }: LatencyArgs) => <span data-testid='orm.latency'>latency {latency} ms</span>;

export type StatusProps = {
  error?: string;
  progress: string;
};

/** Stands in for the browser until the databases are ready. */
export const Status = ({ error, progress }: StatusProps) => (
  <Layout.Flex center classNames='size-full text-fg-muted' role={error ? 'alert' : 'status'}>
    {error ?? progress}
  </Layout.Flex>
);

export const LABELS: Omit<Label, 'uri'>[] = [
  { label: 'Customer', hue: 'emerald' },
  { label: 'Partner', hue: 'sky' },
  { label: 'Lead', hue: 'violet' },
];

/** Completes once the space holds `count` objects of the filter, whichever peer made them. */
export const whenHeld = <T extends Obj.Unknown>(
  space: Space,
  filter: Filter.Filter<T>,
  count: number,
): Effect.Effect<void> =>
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
export const awaitAnnotations = (space: Space): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* whenHeld(space, Filter.type(TagIndex.TagIndex), 1);
    // The labels and the starred tag.
    yield* whenHeld(space, Filter.type(Tag.Tag), LABELS.length + 1);
  });

/**
 * Creates what stars and labels on mapped rows need: the canonical starred tag, some user labels,
 * and the tag index that records which row carries which. All three are replicated objects.
 */
export const createAnnotations = async (space: Space): Promise<Annotations> => {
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

/** What a source gives a projection to read it with. */
export type SourceConnection = Pick<OpenAlexMount.Connection, 'adapters' | 'ids'>;

export type SchemaSource<E> = {
  mounts: Mount.Mount[];
  /** The types the mounts feed, which a space need not have registered before. */
  types: Type.AnyEntity[];
  connect: Effect.Effect<SourceConnection, E, Scope.Scope>;
};

const ALL_TYPES = Query.select(Filter.type(Type.Type)).from(EchoScope.space(), EchoScope.registry());

type SchemaSession = {
  before: Type.AnyEntity[];
  after: Type.AnyEntity[];
  mounts: Mount.Mount[];
};

/** Reads the types of a space, mounts the source with the types it brings, and reads them again. */
const openSchemaSession = <E,>(space: Space, { mounts: mounted, types, connect }: SchemaSource<E>) =>
  Effect.gen(function* () {
    yield* Effect.promise(() => space.waitUntilReady());
    const readTypes = Effect.promise(() => space.db.query(ALL_TYPES).run());
    const before = yield* readTypes;

    const { adapters, ids } = yield* connect;
    const known = new Set(before.map((type) => Type.getTypename(type)));
    const fed = badgesOf(mounted);
    const brought = types.filter((type) => {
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

export type SchemaStoryProps<E> = {
  /** Held by the module, since a new one mounts the source again. */
  source: SchemaSource<E>;
};

/** The types of one space, before and after foreign sources are mounted into it. */
export const SchemaStory = <E,>({ source }: SchemaStoryProps<E>) => {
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
export const openColumns = <E,>(
  space: Space,
  connect: Effect.Effect<SourceConnection, E, Scope.Scope>,
  { mounted, types, latency }: ColumnsOptions,
): Effect.Effect<ColumnBrowser.Source, E | Effect.Error<ReturnType<typeof Projection.make>>, Scope.Scope> =>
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

export const COLUMN_TIMEOUT = { timeout: 30_000 };

/** The columns on screen, for a `play`. */
export const drive = (canvasElement: HTMLElement) => {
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
