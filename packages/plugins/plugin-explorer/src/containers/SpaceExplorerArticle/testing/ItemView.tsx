//
// Copyright 2026 DXOS.org
//

import React, { Fragment, useCallback, useEffect, useMemo } from 'react';

import { type Database, Filter, Obj, Type } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as SelectionModel from '@dxos/graph/SelectionModel';
import { Check } from '@dxos/permission';
import * as Collapsible from '@dxos/react-ui/Collapsible';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
import { DxAnchorActivate } from '@dxos/ui-types';

import { ForceGraph, type ForceGraphProps, describeType } from '#components';
import { useNeighborhoodModel } from '#hooks';

import { type AccessModel, type Actor, explain } from './access.ts';
import { COMPANY_TYPES, FACETS } from './company.ts';
import * as Facet from './Facet.ts';
import { type Origin } from './mapping.ts';
import { ActorAvatar, OriginTag, Section, shortName } from './parts.tsx';
import * as Provenance from './Provenance.ts';
import {
  type Neighbour,
  type View,
  type Writable,
  companyObject,
  facetTargetOf,
  facetWritable,
  fieldWritable,
  neighboursOf,
  titleIn,
} from './view.ts';

/** An object that is chosen, by what the explorer knows of it. */
export type Selection = { id: string; typename: string };

/** A question about access that the item view sends to the Access tab. */
export type Explain = { kind: 'facet'; object: string; facet: string } | { kind: 'type'; typename: string };

export type ItemViewProps = {
  db: Database.Database;
  model: AccessModel;
  /** The reader; nobody is the one nothing is withheld from. */
  actor?: Actor;
  view: View;
  selection?: Selection;
  onSelect: (selection: Selection) => void;
  onExplain: (explain: Explain) => void;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A value in a few words; a ref is named by the neighbours list, so it reads as an arrow here. */
const formatValue = (value: unknown): string => {
  if (value === undefined || value === null) {
    return '';
  }
  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(', ');
  }
  if (isRecord(value)) {
    return Object.values(value).map(formatValue).filter(Boolean).join(' · ');
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
};

const WRITE_ICONS: Readonly<Record<Writable['kind'], string>> = {
  'writable': 'ph--pencil-simple--regular',
  'read-only-source': 'ph--lock-simple--regular',
  'denied': 'ph--prohibit--regular',
};

const describeWritable = (writable: Writable): string => {
  switch (writable.kind) {
    case 'writable':
      return 'You may write this';
    case 'read-only-source':
      return 'Not writable at its source: the mount only reads this column';
    case 'denied':
      return Check.isDenied(writable.result)
        ? `You may not write this: ${Check.describeReason(writable.result.reason)}`
        : 'You may not write this';
  }
};

type RowProps = {
  name: string;
  value: string;
  origin: Origin;
  writable?: Writable;
  /** False where the heading above already says where the value came from. */
  tagged?: boolean;
};

/** One value with where it came from and whether the reader may write it. */
const Row = ({ name, value, origin, writable, tagged = true }: RowProps) => (
  <>
    <dt className='truncate py-0.5 text-fg-subtle' title={name}>
      {name}
    </dt>
    <dd className='truncate py-0.5' title={value}>
      {value}
    </dd>
    <dd className={RAIL}>
      <span className='flex min-w-0 grow'>{tagged && <OriginTag origin={origin} />}</span>
      {writable && (
        <span title={describeWritable(writable)} data-writable={writable.kind} className='flex shrink-0'>
          <Icon.Icon
            icon={WRITE_ICONS[writable.kind]}
            size='xs'
            classNames={writable.kind === 'writable' ? 'text-accent-text' : 'text-fg-subtle'}
          />
        </span>
      )}
    </dd>
  </>
);

/** What tells two origins apart at the size of a tag. */
const originLabel = (origin: Origin): string => (origin.kind === 'first-party' ? 'first-party' : origin.mount);

const ROWS = 'grid grid-cols-[7rem_minmax(5rem,1fr)_9rem] items-center gap-x-3 text-xs';

/** The last cell of a row: where the value came from, who reads it and whether the reader may write it, apart from the value. */
const RAIL = 'flex min-w-0 items-center gap-1 self-stretch border-s border-separator py-0.5 ps-3';

type ConflictsProps = {
  /** The field or facet that more than one row gives. */
  name: string;
  /** The value in use; absent where the reader may not read it. */
  used?: { value: unknown; origin: Origin };
  conflicts: readonly Provenance.Conflict[];
};

/** A mark on a field or facet that more than one row gives, which opens on the value in use and each of the others. */
const Conflicts = ({ name, used, conflicts }: ConflictsProps) => {
  if (conflicts.length === 0) {
    return null;
  }
  const values = [
    { state: 'in use', value: used?.value, origin: used?.origin },
    ...conflicts.map(({ value, origin }) => ({ state: 'not used', value, origin })),
  ];
  return (
    <Collapsible.Root classNames='col-span-full' data-testid='company.item.conflict' data-conflict={name}>
      <Collapsible.Trigger data-testid='company.item.conflict.toggle'>
        <Tag.Tag hue='warning' classNames='gap-1'>
          <Icon.Icon icon='ph--warning--regular' size='xs' />
          {conflicts.length === 1 ? '1 conflict' : `${conflicts.length} conflicts`}
        </Tag.Tag>
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ul className='flex flex-col gap-1 py-1 ps-6 text-xs' data-testid='company.item.conflict.values'>
          {values.map(({ state, value, origin }, index) => (
            <li key={index} className='flex items-center gap-2' data-state={state}>
              <span className='w-14 shrink-0 text-fg-subtle'>{state}</span>
              <span className={index === 0 ? 'min-w-0 grow break-words' : 'min-w-0 grow break-words text-fg-muted'}>
                {origin ? formatValue(value) : 'withheld'}
              </span>
              {origin && <OriginTag origin={origin} />}
            </li>
          ))}
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  );
};

type NeighbourGraphProps = { object: Obj.Unknown; onSelect: (id: string) => void };

/** The objects one step away, drawn by the explorer's own force graph over the reader's space. */
const NeighbourGraph = ({ object, onSelect }: NeighbourGraphProps) => {
  const model = useNeighborhoodModel(object, 1);
  const selection = useMemo(() => new SelectionModel.SelectionModel({ mode: 'single' }), [object.id]);
  // A click on a node selects it in the graph's own model, which is how the graph says what was clicked.
  useEffect(
    () =>
      selection.subscribe((selected) => {
        const [id] = [...selected].filter((id) => id !== object.id);
        if (id) {
          onSelect(id);
        }
      }),
    [selection, object.id, onSelect],
  );
  // The explorer's graphs show a node's card where the pointer rests on it, which the preview plugin draws.
  const handleInspect = useCallback<NonNullable<ForceGraphProps['onInspect']>>((node, event) => {
    const entity = node?.data?.data.object;
    // A node is drawn in SVG and a card is anchored to an HTML element, so it opens against the graph's own box.
    const trigger = event.target instanceof Element ? event.target.closest('div') : null;
    if (!entity || !Obj.isObject(entity) || !trigger) {
      return;
    }
    const eid = Obj.getURI(entity);
    trigger.dispatchEvent(new DxAnchorActivate({ eid, kind: 'card', trigger, label: Obj.getLabel(entity) ?? eid }));
  }, []);
  return (
    <div className='relative h-56 border-t border-separator' data-testid='company.neighbours.graph'>
      {model && <ForceGraph model={model} selection={selection} drag onInspect={handleInspect} />}
    </div>
  );
};

type NeighbourRowsProps = { neighbours: readonly Neighbour[]; onSelect: (selection: Selection) => void };

const NeighbourRows = ({ neighbours, onSelect }: NeighbourRowsProps) => (
  <ul className='flex flex-col gap-0.5 text-xs' data-testid='company.neighbours'>
    {neighbours.map(({ direction, via, relation, id, typename, title }, index) => {
      const { icon, hue, name } = describeType(COMPANY_TYPES, typename);
      return (
        <li key={`${direction}:${via}:${id}:${index}`}>
          <button
            className='flex w-full items-center gap-1.5 rounded-sm px-1 py-0.5 text-start hover:bg-hover-surface'
            data-direction={direction}
            data-testid='company.neighbour'
            title={`${direction === 'out' ? 'Refers to' : 'Referred to by'} ${name} at ${via}`}
            onClick={() => onSelect({ id, typename })}
          >
            <Icon.Icon
              icon={direction === 'out' ? 'ph--arrow-right--regular' : 'ph--arrow-left--regular'}
              size='xs'
              classNames={direction === 'out' ? 'text-accent-text' : 'text-fg-subtle'}
            />
            <Icon.Icon icon={icon ?? 'ph--cube--regular'} hue={hue} size='xs' />
            <span className='min-w-0 grow truncate'>{title}</span>
            <span className='shrink-0 text-fg-subtle'>{relation ? shortName(via) : via}</span>
          </button>
        </li>
      );
    })}
  </ul>
);

/** The annotations that are part of how the story works, not of what the object says. */
const HIDDEN_ANNOTATIONS = new Set<string>([
  Provenance.RecordAnnotation.key,
  Facet.WithheldAnnotation.key,
  ...FACETS.map(({ id }) => id),
]);

/**
 * All there is to say of one object as its reader has it: its fields, facets, other annotations and foreign keys,
 * each with where it came from, and the objects one step away.
 */
export const ItemView = ({ db, model, actor, view, selection, onSelect, onExplain }: ItemViewProps) => {
  const [object] = useQuery(db, selection ? Filter.id(Obj.ID.make(selection.id)) : Filter.nothing());
  const neighbours = useMemo(() => (selection ? neighboursOf(view, selection.id) : []), [view, selection?.id]);
  if (!selection || !object || !Obj.isObject(object)) {
    return (
      <Flex center classNames='h-full px-6 text-center text-sm text-fg-subtle' data-testid='company.item.empty'>
        Choose an object in the browser to see its fields, facets and keys, and where each came from.
      </Flex>
    );
  }

  const typename = Obj.getTypename(object) ?? selection.typename;
  const { icon, hue, name } = describeType(COMPANY_TYPES, typename);
  const company = companyObject(object.id);
  const provenance = Provenance.of(object);
  const facets = Facet.list(
    object,
    FACETS.filter(({ of }) => Type.getTypename(of) === typename),
  );
  const annotations = Object.entries(Obj.getMeta(object).annotations).filter(([key]) => !HIDDEN_ANNOTATIONS.has(key));
  const conflictsOf = (key: 'field' | 'facet', name: string) =>
    provenance.conflicts.filter((conflict) => conflict[key] === name);
  // A field whose value in use is withheld is on the object only as what else was given for it.
  const withheldFields = [...new Set(provenance.conflicts.flatMap(({ field }) => field ?? []))].filter(
    (field) => !(field in provenance.fields),
  );
  const refs = new Set(
    neighbours
      .filter(({ direction, relation }) => direction === 'out' && !relation)
      .map(({ via }) => via.split('.')[0]),
  );

  return (
    <ScrollArea.Root orientation='vertical' classNames='dx-base-surface h-full' data-testid='company.item'>
      <ScrollArea.Viewport>
        <Flex gap='sm' align='center' classNames='border-b border-separator px-3 py-2'>
          <Icon.Icon icon={icon ?? 'ph--cube--regular'} hue={hue} size='md' />
          <div className='min-w-0 grow'>
            <div className='truncate text-sm font-medium' data-testid='company.item.title'>
              {Obj.getLabel(object) ?? titleIn(view, object.id) ?? name}
            </div>
            <div className='truncate text-xs text-fg-subtle'>{typename}</div>
          </div>
        </Flex>

        <Section title='Fields' icon='ph--list-dashes--regular' testId='company.item.fields'>
          {Object.keys(provenance.fields).length === 0 && withheldFields.length === 0 && (
            <p className='text-xs text-fg-subtle'>No system gave this object a field of its own.</p>
          )}
          <dl className={ROWS}>
            {Object.entries(provenance.fields).map(([field, origin]) => (
              <Fragment key={field}>
                <Row
                  name={field}
                  value={refs.has(field) ? 'see neighbours' : formatValue(Reflect.get(object, field))}
                  origin={origin}
                  writable={company && fieldWritable(model, actor, company, field, origin)}
                />
                <Conflicts
                  name={field}
                  used={{ value: Reflect.get(object, field), origin }}
                  conflicts={conflictsOf('field', field)}
                />
              </Fragment>
            ))}
            {withheldFields.map((field) => (
              <Fragment key={field}>
                <dt className='truncate text-fg-subtle'>{field}</dt>
                <dd className='col-span-2 text-fg-subtle'>withheld</dd>
                <Conflicts name={field} conflicts={conflictsOf('field', field)} />
              </Fragment>
            ))}
          </dl>
        </Section>

        <Section title='Facets' icon='ph--stack--regular' testId='company.item.facets'>
          {facets.length === 0 && <p className='text-xs text-fg-subtle'>No system gave this object a facet.</p>}
          <Flex column gap='sm'>
            {facets.map(({ facet, value }) => {
              const noted = provenance.facets[facet.id];
              const target = company && facetTargetOf(company, facet.id);
              const readers = target
                ? model.actors.filter((entry) => Check.isAllowed(explain(model, entry, 'read', target)))
                : [];
              return (
                <div key={facet.id} data-testid='company.item.facet' data-facet={facet.name} data-state={value._tag}>
                  <div className={ROWS}>
                    <div className='col-span-2 flex min-w-0 items-center gap-2 self-start py-0.5'>
                      <span className='shrink-0 font-medium'>{facet.label}</span>
                      <span className='min-w-0 grow truncate text-fg-subtle'>{facet.id}</span>
                    </div>
                    <div className={`${RAIL} flex-wrap`}>
                      {value._tag === 'present' && noted && <OriginTag origin={noted.origin} />}
                      {readers.length > 0 && (
                        <span
                          className='flex w-full items-center -space-x-1 pt-0.5'
                          title={`May read this facet: ${readers.map(({ name }) => name).join(', ')}`}
                          data-testid='company.item.facet.readers'
                          data-count={readers.length}
                        >
                          {readers.slice(0, 3).map((entry) => (
                            <ActorAvatar key={entry.id} actor={entry} size='xs' />
                          ))}
                          {readers.length > 3 && <span className='ps-2 text-fg-subtle'>+{readers.length - 3}</span>}
                        </span>
                      )}
                      {value._tag === 'withheld' && (
                        <button
                          className='flex items-center gap-1 text-fg-subtle hover:text-accent-text'
                          data-testid='company.item.withheld'
                          title='Why is this withheld?'
                          onClick={() => onExplain({ kind: 'facet', object: object.id, facet: facet.id })}
                        >
                          <Icon.Icon icon='ph--eye-slash--regular' size='xs' />
                          <Tag.Tag hue='rose'>withheld</Tag.Tag>
                        </button>
                      )}
                    </div>
                  </div>
                  {value._tag === 'present' && (
                    <dl className={ROWS}>
                      {Object.entries(value.value).map(([field, entry]) => {
                        const origin = noted?.fields[field] ?? { kind: 'first-party' as const };
                        return (
                          <Row
                            key={field}
                            name={field}
                            value={formatValue(entry)}
                            origin={origin}
                            writable={company && facetWritable(model, actor, company, facet.id, origin)}
                            tagged={originLabel(origin) !== (noted ? originLabel(noted.origin) : undefined)}
                          />
                        );
                      })}
                    </dl>
                  )}
                  <Conflicts
                    name={facet.name}
                    used={value._tag === 'present' && noted ? { value: value.value, origin: noted.origin } : undefined}
                    conflicts={conflictsOf('facet', facet.id)}
                  />
                </div>
              );
            })}
          </Flex>
        </Section>

        {annotations.length > 0 && (
          <Section title='Annotations' icon='ph--tag--regular' testId='company.item.annotations'>
            <dl className={ROWS}>
              {annotations.map(([key, value]) => (
                <Row key={key} name={shortName(key)} value={formatValue(value)} origin={{ kind: 'first-party' }} />
              ))}
            </dl>
          </Section>
        )}

        <Section title='Foreign keys' icon='ph--key--regular' note='meta.keys' testId='company.item.keys'>
          <dl className={ROWS}>
            {provenance.keys.map(({ source, id, origin }) => (
              <Row key={`${source} ${id}`} name={source} value={id} origin={origin} />
            ))}
          </dl>
        </Section>

        <Section title='Neighbours' icon='ph--graph--regular' testId='company.item.neighbours'>
          <NeighbourRows neighbours={neighbours} onSelect={onSelect} />
        </Section>
        <NeighbourGraph
          object={object}
          onSelect={(id) => {
            const neighbour = neighbours.find((entry) => entry.id === id);
            if (neighbour) {
              onSelect({ id, typename: neighbour.typename });
            }
          }}
        />
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};
