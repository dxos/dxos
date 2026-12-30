//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { SchemaFields } from '../SchemaFields/index.ts';
import { FOOT_HEIGHT, HEADER_HEIGHT, ROW_HEIGHT } from './schema-layout.ts';
import {
  type SchemaEntity,
  type SchemaNeighbor,
  createSchemaModel,
  getCentralEntity,
  getNeighbors,
  toFieldItem,
} from './schema-model.ts';
import { type SchemaBrowserProps } from './SchemaBrowser.tsx';

const iconOf = ({ icon, kind }: SchemaEntity) =>
  icon ?? (kind === 'relation' ? 'ph--link--regular' : 'ph--cube--regular');

type NeighborListProps = {
  direction: 'incoming' | 'outgoing';
  title: string;
  neighbors: readonly SchemaNeighbor[];
  onSelect: (id: string) => void;
};

/** The types at one side of the type in the middle, each a step to it. */
const NeighborList = ({ direction, title, neighbors, onSelect }: NeighborListProps) =>
  neighbors.length === 0 ? null : (
    <section aria-label={title} data-testid={`schema-browser.${direction}`}>
      <h3 className='px-2 pb-1 text-xs text-description'>{title}</h3>
      <Flex asChild column gap='xs'>
        <ul>
          {neighbors.map(({ entity, labels }) => (
            <li key={entity.id}>
              <Button.Root
                variant='ghost'
                classNames='w-full justify-start gap-2'
                data-testid='schema-browser.neighbor'
                data-typename={entity.typename}
                onClick={() => onSelect(entity.id)}
              >
                <Icon.Icon icon={iconOf(entity)} hue={entity.hue} />
                <span className='shrink-0 truncate'>{entity.label}</span>
                <span className='min-w-0 grow truncate text-end text-xs text-description'>{labels.join(', ')}</span>
              </Button.Root>
            </li>
          ))}
        </ul>
      </Flex>
    </section>
  );

/**
 * One type between the types that refer to it and the types it refers to, each of which a click puts in the middle. It
 * is what a pane too narrow for the canvas shows.
 */
export const SchemaColumn = ({
  classNames,
  types,
  badges,
  counts,
  onOpen,
  selected,
  onSelect,
  home,
}: Omit<SchemaBrowserProps, 'layout'>) => {
  const { t } = Hooks.useTranslation(translationKey);
  const model = useMemo(() => createSchemaModel(types), [types]);
  // A step taken here, until the host chooses a type or sends the view home.
  const [stepped, setStepped] = useState<string>();
  useEffect(() => setStepped(undefined), [selected, home]);
  const entity =
    model.entities.find(({ id }) => id === stepped) ??
    model.entities.find(({ typename }) => typename === selected) ??
    getCentralEntity(model);
  const { incoming, outgoing } = useMemo(
    () => (entity ? getNeighbors(model, entity.id) : { incoming: [], outgoing: [] }),
    [model, entity],
  );

  if (!entity) {
    return (
      <Flex center classNames={mx('h-full text-description', classNames)} role='status'>
        {t('schema.empty.message')}
      </Flex>
    );
  }

  const known = new Set(model.entities.map(({ id }) => id));
  const handleSelect = (id: string) => {
    const next = model.entities.find((entity) => entity.id === id);
    if (next) {
      setStepped(id);
      onSelect?.(next.typename);
    }
  };
  const { kind, typename, label, hue, fields } = entity;
  const badge = badges?.[typename];
  const count = counts?.[typename] ?? 0;

  return (
    <ScrollArea.Root orientation='vertical' classNames={classNames}>
      <ScrollArea.Viewport classNames='p-2' data-testid='schema-browser.column' data-focus={typename}>
        <Flex column gap='sm'>
          <NeighborList
            direction='incoming'
            title={t('schema.incoming.label')}
            neighbors={incoming}
            onSelect={handleSelect}
          />
          <Card.Root
            classNames='gap-0 overflow-hidden border-separator bg-card-surface p-0 outline outline-2 -outline-offset-2 outline-focus'
            data-testid='schema-browser.entity'
            data-entity={entity.id}
            data-typename={typename}
            data-kind={kind}
          >
            <Flex gap='xs' align='center' classNames='shrink-0 px-2' style={{ height: HEADER_HEIGHT }}>
              <Icon.Icon icon={iconOf(entity)} hue={hue} />
              <Card.Title truncate classNames='grow text-sm'>
                {label}
              </Card.Title>
              {badge !== undefined && (
                <Tag.Tag hue='info' data-testid='schema-browser.badge'>
                  {badge}
                </Tag.Tag>
              )}
              {onOpen && kind === 'object' && (
                <Button.Root
                  variant='ghost'
                  iconOnly
                  icon='ph--caret-circle-right--regular'
                  label={t('schema.browse.label')}
                  data-testid='schema-browser.browse'
                  onClick={() => onOpen(typename)}
                />
              )}
            </Flex>
            {fields.length > 0 && (
              <SchemaFields
                classNames='border-t border-separator px-2'
                // A type can be gone to only where it is drawn, and is not the one in the middle already.
                fields={fields.map(toFieldItem).map(({ target, ...field }) => ({
                  ...field,
                  target: target !== undefined && target !== typename && known.has(target) ? target : undefined,
                }))}
                rowHeight={ROW_HEIGHT}
                onTargetClick={handleSelect}
              />
            )}
            {count > 0 && (
              <Flex
                align='center'
                classNames='shrink-0 border-t border-separator px-2 text-xs text-description'
                style={{ height: ROW_HEIGHT }}
                data-testid='schema-browser.count'
              >
                {t('schema.object-count.label', { count })}
              </Flex>
            )}
            <Flex
              align='start'
              classNames='shrink-0 px-2 text-xs text-fg-subtle'
              style={{ height: FOOT_HEIGHT }}
              data-testid='schema-browser.typename'
            >
              <span className='truncate' style={{ lineHeight: `${ROW_HEIGHT}px` }}>
                {typename}
              </span>
            </Flex>
          </Card.Root>
          <NeighborList
            direction='outgoing'
            title={t('schema.outgoing.label')}
            neighbors={outgoing}
            onSelect={handleSelect}
          />
        </Flex>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

SchemaColumn.displayName = 'SchemaColumn';
