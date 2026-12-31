//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent, type ReactNode, useCallback, useEffect, useMemo } from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Database, Entity, Obj, Type } from '@dxos/echo';
import { Listbox } from '@dxos/react-ui-list';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { type BrowserState, describeType, getTypeRefs, readRefTargets } from '#components';

import { useExplorerViewState } from '../../ExplorerArticle/view-state.ts';
import { SpaceExplorerArticle } from '../SpaceExplorerArticle.tsx';
import { type AccessModel, type Actor } from './access.ts';
import { COMPANY_TYPES, SOURCE_BADGES } from './company.ts';
import * as Gateway from './Gateway.ts';
import { type Explain, ItemView, type Selection } from './ItemView.tsx';
import { type Mount } from './mapping.ts';
import { MOUNTS, SOURCES } from './mounts.ts';
import { ActorAvatar, Section, StatusTag, SYSTEM_HUES, shortName } from './parts.tsx';
import { type Reader, type View } from './view.ts';

/** Where the Ontology tab is asked to go: a type's objects, or one of them. */
export type Goto = { typename: string; id?: string };

export type OntologyTabProps = {
  db: Database.Database;
  /** Keys the explorer's own view state, which this tab reads the selection from and writes a place to go to. */
  spaceId: string;
  model: AccessModel;
  actor?: Actor;
  view: View;
  readers: Readonly<Record<string, readonly Reader[]>>;
  mount?: string;
  onMountChange: (mount: string | undefined) => void;
  goto?: Goto;
  onGone: () => void;
  onExplain: (explain: Explain, actor?: string) => void;
  onCredential: (credential: string) => void;
};

/** The most faces a type's box shows before it counts the rest. */
const MAX_FACES = 5;

type TypeReadersProps = {
  typename: string;
  readers: readonly Reader[];
  onActor: (actor: string) => void;
};

/** Who reads a type, at the foot of its box: those who read all of it first, then those who read some. */
const TypeReaders = ({ typename, readers, onActor }: TypeReadersProps) => {
  const sorted = [...readers].sort(
    (left, right) => Number(right.visible === right.total) - Number(left.visible === left.total),
  );
  const shown = sorted.slice(0, MAX_FACES);
  const open = (event: MouseEvent, actor: string) => {
    // The box frames itself on a click, which a click on a face is not.
    event.stopPropagation();
    onActor(actor);
  };
  return (
    <Flex align='center' classNames='shrink-0 -space-x-1' data-testid='company.readers' data-typename={typename}>
      {shown.map(({ actor, visible, total }) => (
        <button
          key={actor.id}
          className='flex rounded-full'
          title={`${actor.name} reads ${visible === total ? 'all' : `${visible} of ${total}`}`}
          data-testid='company.reader-face'
          onClick={(event) => open(event, actor.id)}
        >
          <ActorAvatar actor={actor} size='xs' partial={visible < total} />
        </button>
      ))}
      {sorted.length > shown.length && (
        <span
          className='ps-2 text-xs text-fg-subtle'
          title={sorted
            .slice(MAX_FACES)
            .map(({ actor, visible, total }) => `${actor.name}${visible < total ? ` (${visible} of ${total})` : ''}`)
            .join(', ')}
        >
          +{sorted.length - shown.length}
        </span>
      )}
    </Flex>
  );
};

/** What a mount gives the graph, counted from its mapping and its rows. */
const statsOf = ({ name, types, facets = [] }: Mount) => {
  const tables = SOURCES.find(({ mount }) => mount.name === name)?.tables ?? {};
  return {
    tables: new Set([...types, ...facets].map(({ table }) => table)).size,
    rows: Object.values(tables).reduce((total, rows) => total + rows.length, 0),
    types: new Set(types.map(({ typename }) => typename)).size,
    facets: new Set([
      ...facets.map(({ facet }) => facet),
      ...types.flatMap(({ fields }) =>
        fields.flatMap((field) => ('facet' in field && field.facet ? [field.facet] : [])),
      ),
    ]).size,
  };
};

const typeName = (typename: string): string => describeType(COMPANY_TYPES, typename).name;

/** What a mount's tables become: a type, a relation, or a facet of a type. */
const contributionsOf = ({ types, facets = [] }: Mount) => [
  ...types.flatMap(({ table, typename, fields, relations = [] }) => [
    { table, typename, kind: 'type' as const, name: typeName(typename) },
    ...[...new Set(fields.flatMap((field) => ('facet' in field && field.facet ? [field.facet] : [])))].map((facet) => ({
      table,
      typename,
      kind: 'facet' as const,
      name: `${typeName(typename)} · ${shortName(facet)}`,
    })),
    ...relations.map((relation) => ({
      table,
      typename,
      kind: 'relation' as const,
      name: typeName(relation.typename),
    })),
  ]),
  ...facets.map(({ table, of, facet }) => ({
    table,
    typename: of,
    kind: 'facet' as const,
    name: `${typeName(of)} · ${shortName(facet)}`,
  })),
];

const CONTRIBUTION_ICONS = {
  type: 'ph--cube--regular',
  facet: 'ph--stack--regular',
  relation: 'ph--link--regular',
} as const;

type MountsRailProps = Pick<OntologyTabProps, 'model' | 'mount' | 'onMountChange' | 'onCredential'> & {
  onBrowse: (typename: string) => void;
};

/** The systems mounted into the graph, each with what it gives and whether its credential still lets it be read. */
const MountsRail = ({ model, mount: selected, onMountChange, onCredential, onBrowse }: MountsRailProps) => {
  const items = useMemo(
    () => MOUNTS.map(({ name, label, icon, source }) => ({ value: name, label, icon, description: source })),
    [],
  );
  const mount = MOUNTS.find(({ name }) => name === selected);
  const credential = mount && Gateway.credentialOf(mount);
  return (
    <ScrollArea.Root orientation='vertical' classNames='h-full' data-testid='company.mounts'>
      <ScrollArea.Viewport>
        <Listbox.Root
          size='sm'
          items={items}
          value={selected ?? ''}
          onValueChange={onMountChange}
          onDeselect={() => onMountChange(undefined)}
        >
          <Listbox.Content aria-label='Connected mounts'>
            <Listbox.ItemGroup>
              <Listbox.ItemGroupLabel>Connected mounts</Listbox.ItemGroupLabel>
              {MOUNTS.map((entry) => {
                const stats = statsOf(entry);
                const resources = model.groups.filter(({ system }) => system === entry.name).length;
                return (
                  <Listbox.Item key={entry.name} id={entry.name} data-testid='company.mount' data-mount={entry.name}>
                    <Listbox.ItemIcon hue={SYSTEM_HUES[entry.name]} />
                    <Listbox.ItemText>
                      <span className='flex items-center justify-between gap-2'>
                        <span className='truncate'>{entry.label}</span>
                        <StatusTag status={Gateway.status(entry)} />
                      </span>
                    </Listbox.ItemText>
                    <Listbox.ItemDescription classNames='whitespace-normal text-xs'>
                      {entry.source}
                      <br />
                      {stats.tables} tables · {stats.rows} rows
                      <br />
                      {stats.types} types · {stats.facets} facets · {resources} resources
                    </Listbox.ItemDescription>
                  </Listbox.Item>
                );
              })}
            </Listbox.ItemGroup>
          </Listbox.Content>
        </Listbox.Root>

        {mount && (
          <Section title={mount.label} icon={mount.icon} note='gives the graph' testId='company.mount.detail'>
            <ul className='flex flex-col gap-0.5 text-xs'>
              {contributionsOf(mount).map(({ table, typename, kind, name }) => (
                <li key={`${table}:${kind}:${name}`}>
                  <button
                    className='flex w-full items-center gap-1.5 rounded-sm px-1 py-0.5 text-start hover:bg-hover-surface'
                    title={`Browse ${typeName(typename)}`}
                    onClick={() => onBrowse(typename)}
                  >
                    <span className='shrink-0 font-mono text-fg-subtle'>{table}</span>
                    <Icon.Icon icon='ph--arrow-right--regular' size='xs' classNames='text-fg-subtle' />
                    <Icon.Icon icon={CONTRIBUTION_ICONS[kind]} size='xs' />
                    <span className='truncate'>{name}</span>
                  </button>
                </li>
              ))}
            </ul>
            {credential && (
              <button
                className='mt-2 flex w-full items-center gap-1.5 rounded-sm px-1 py-0.5 text-start text-xs hover:bg-hover-surface'
                data-testid='company.mount.credential'
                title='Show in the vault'
                onClick={() => onCredential(credential.id)}
              >
                <Icon.Icon icon='ph--vault--regular' size='xs' classNames='text-fg-subtle' />
                <span className='grow truncate'>{credential.label}</span>
                <StatusTag status={credential.status} />
              </button>
            )}
          </Section>
        )}

        <Flex column gap='xs' classNames='px-3 py-2 text-xs text-fg-subtle' data-testid='company.legend'>
          <span>On each type, who reads it:</span>
          <Flex gap='sm' align='center'>
            <span className='size-3 rounded-full bg-accent-bg' />
            reads every object
          </Flex>
          <Flex gap='sm' align='center'>
            <span className='size-3 rounded-full outline-dashed outline-1 outline-separator' />
            reads some of them
          </Flex>
        </Flex>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

type Item = BrowserState['columns'][number]['selection'][number];

/** The object the browser's last column with a choice has chosen. */
const selectionOf = (
  columns: readonly { selection: readonly { id: string; typename: string }[] }[] | undefined,
): Selection | undefined => {
  const chosen = columns?.findLast(({ selection }) => selection.length > 0)?.selection.at(-1);
  return chosen && { id: chosen.id, typename: chosen.typename };
};

/**
 * The graph as its reader has it: the mounts that feed it, the explorer's ontology and browser over the reader's
 * space, and all there is to say of the object that is chosen.
 */
export const OntologyTab = ({
  db,
  spaceId,
  model,
  actor,
  view,
  readers,
  mount,
  onMountChange,
  goto,
  onGone,
  onExplain,
  onCredential,
}: OntologyTabProps) => {
  const [state, update] = useExplorerViewState(spaceId);
  const browsing = state.view === 'browser';
  const selection = browsing ? selectionOf(state.browser?.columns) : undefined;
  // The boxes open without their fields, so that the faces at their feet can be read; the viewer may show them.
  useEffect(() => {
    if (state.detailed === undefined) {
      update((kept) => ({ ...kept, detailed: false }));
    }
  }, [state.detailed, update]);

  const go = useCallback(
    ({ typename, id }: Goto) => {
      const object = id === undefined ? undefined : db.getObjectById(Obj.ID.make(id));
      const type = object && Entity.getType(object);
      const item: Item | undefined = object && {
        id: object.id,
        uri: Entity.getURI(object),
        typename,
        refs: type
          ? getTypeRefs(type, COMPANY_TYPES).flatMap((ref) =>
              readRefTargets(ref, object).length > 0 ? [ref.path] : [],
            )
          : [],
      };
      update(({ browser, ...kept }) => ({
        ...kept,
        view: 'browser',
        browsed: typename,
        ...(item && {
          browser: { columns: [{ source: { kind: 'type', typename }, filter: '', selection: [item] }] },
        }),
      }));
    },
    [db, update],
  );

  // A place to go to that was asked for on the other tab, taken once the reader's space is the one shown.
  useEffect(() => {
    if (goto) {
      go(goto);
      onGone();
    }
  }, [goto, go, onGone]);

  const contributed = useMemo(() => {
    const found = MOUNTS.find(({ name }) => name === mount);
    return found && contributionsOf(found);
  }, [mount]);
  const badges = useMemo(
    () =>
      contributed
        ? Object.fromEntries(
            COMPANY_TYPES.map((type) => Type.getTypename(type)).flatMap((typename) => {
              const kinds = contributed.filter((entry) => entry.typename === typename && entry.kind !== 'relation');
              const tables = [...new Set(kinds.map(({ table }) => table))];
              const facetsOnly = kinds.length > 0 && kinds.every(({ kind }) => kind === 'facet');
              return tables.length > 0 ? [[typename, `${tables.join(', ')}${facetsOnly ? ' · facet' : ''}`]] : [];
            }),
          )
        : SOURCE_BADGES,
    [contributed],
  );
  const adornments = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(readers).map(([typename, entries]): [string, ReactNode] => [
          typename,
          <TypeReaders
            key={typename}
            typename={typename}
            readers={entries}
            onActor={(id) => onExplain({ kind: 'type', typename }, id)}
          />,
        ]),
      ),
    [readers, onExplain],
  );

  return (
    <div
      className={
        browsing
          ? 'grid h-full grid-cols-[16rem_minmax(0,1fr)_26rem] overflow-hidden'
          : 'grid h-full grid-cols-[16rem_minmax(0,1fr)] overflow-hidden'
      }
    >
      <div className='overflow-hidden border-e border-separator'>
        <MountsRail
          model={model}
          mount={mount}
          onMountChange={onMountChange}
          onCredential={onCredential}
          onBrowse={(typename) => go({ typename })}
        />
      </div>
      <div className='overflow-hidden'>
        <SpaceExplorerArticle
          role={AppSurface.Article.role}
          attendableId={spaceId}
          db={db}
          badges={badges}
          adornments={adornments}
        />
      </div>
      {browsing && (
        <div className='overflow-hidden border-s border-separator'>
          <ItemView
            db={db}
            model={model}
            actor={actor}
            view={view}
            selection={selection}
            onSelect={go}
            onExplain={(explain) => onExplain(explain)}
          />
        </div>
      )}
    </div>
  );
};
