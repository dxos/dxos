//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { type MouseEvent, createContext, useContext, useMemo } from 'react';

import { type Type } from '@dxos/echo';
import {
  Canvas,
  type CreateProps,
  type NodeViewProps,
  createNodeRegistry,
  defaultNodePrototypes,
  defaultNodeTypes,
  useCanvasNavigation,
} from '@dxos/react-ui-canvas';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import type * as Util from '@dxos/react-ui/Util';
import { type Node, nodeBase } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { ExplorerNamespace } from '../../namespace.ts';
import { shortTypename } from '../Visualization/index.ts';
import {
  ENTITY_KIND,
  HEADER_HEIGHT,
  LANE,
  ROW_HEIGHT,
  isDetailed,
  layoutSchema,
  visibleFields,
} from './schema-layout.ts';
import { type SchemaEntity, type SchemaField, createSchemaModel } from './schema-model.ts';

const EntityNode = Schema.Struct({ kind: Schema.Literal(ENTITY_KIND), ...nodeBase });

const createEntityNode = (props: CreateProps): Node => ({ kind: ENTITY_KIND, ...props });

/** Node views get no host props, so the boxes' data reaches them through context. */
const EntityContext = createContext<{
  entities: ReadonlyMap<string, SchemaEntity>;
  badges: Readonly<Record<string, string>>;
  /** Absent where the objects are not counted, so no box says how many it has. */
  counts?: Readonly<Record<string, number>>;
  /** Whether boxes list their fields. */
  detailed: boolean;
  onOpen?: (typename: string) => void;
}>({ entities: new Map(), badges: {}, detailed: true });

const FieldRow = ({ name, kind, many, keyed, target }: SchemaField) => (
  <Flex asChild gap='sm' align='center' justify='between' classNames='px-2 text-xs' style={{ height: ROW_HEIGHT }}>
    <li data-testid='schema-diagram.field'>
      <span className='truncate'>{name}</span>
      <span className='shrink-0 text-description'>
        {target ? shortTypename(target) : kind}
        {many && (keyed ? '{}' : '[]')}
      </span>
    </li>
  </Flex>
);

const EntityView = ({ node }: NodeViewProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const { entities, badges, counts, detailed, onOpen } = useContext(EntityContext);
  const { commands: navigation } = useCanvasNavigation('SchemaDiagram');
  const entity = entities.get(node.id);
  if (!entity) {
    return null;
  }
  const { kind, typename, label, icon, hue } = entity;
  const { fields, hidden } = visibleFields(entity.fields);
  const badge = badges[typename];
  const count = counts?.[typename] ?? 0;
  const handleFrame = () => navigation.fitNodes([node.id]);
  const handleOpen = (event: MouseEvent) => {
    event.stopPropagation();
    onOpen?.(typename);
  };
  return (
    <Card.Root
      classNames={mx(
        'dx-cover gap-0 overflow-hidden border-separator p-0',
        // The canvas is no surface level of its own, so the card's relative level alone paints it as the canvas.
        kind === 'missing' ? 'border-dashed' : 'bg-card-surface',
      )}
      title={[typename, ...entity.fields.map(({ name }) => name)].join('\n')}
      data-testid='schema-diagram.entity'
      data-typename={typename}
      data-kind={kind}
      onClick={handleFrame}
    >
      <Flex gap='xs' align='center' classNames='shrink-0 px-2' style={{ height: HEADER_HEIGHT }}>
        <Icon.Icon icon={icon ?? (kind === 'relation' ? 'ph--link--regular' : 'ph--cube--regular')} hue={hue} />
        <Card.Title truncate classNames='grow text-sm'>
          {label}
        </Card.Title>
        {badge !== undefined && (
          <Tag.Tag hue='info' data-testid='schema-diagram.badge'>
            {badge}
          </Tag.Tag>
        )}
        {onOpen && kind === 'object' && (
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--columns--regular'
            label={t('schema.browse.label')}
            data-testid='schema-diagram.browse'
            onClick={handleOpen}
          />
        )}
      </Flex>
      {/* Rows a query source mounts are not counted, so a type with none says nothing in place of zero. */}
      {count > 0 && (
        <Flex
          align='center'
          classNames={mx('shrink-0 px-2 text-xs text-description', detailed && 'border-b border-separator')}
          style={{ height: ROW_HEIGHT }}
          data-testid='schema-diagram.count'
        >
          {t('schema.object-count.label', { count })}
        </Flex>
      )}
      {detailed && (
        <ul>
          {fields.map((field) => (
            <FieldRow key={field.name} {...field} />
          ))}
          {hidden > 0 && (
            <li className='px-2 text-xs text-description'>{t('schema.more-fields.label', { count: hidden })}</li>
          )}
          {kind === 'missing' && <li className='px-2 text-xs text-description'>{t('schema.missing-type.label')}</li>}
        </ul>
      )}
    </Card.Root>
  );
};

/** The canvas's node types with the box of a type among them. */
export const schemaNodes = createNodeRegistry(
  {
    ...defaultNodeTypes,
    [ENTITY_KIND]: {
      name: 'Type',
      icon: 'ph--cube--regular',
      schema: EntityNode,
      component: EntityView,
      create: createEntityNode,
      defaultSize: { width: 3, height: 3 },
      resizable: false,
      palette: false,
      portsPerSide: 1,
      bare: true,
    },
  },
  defaultNodePrototypes,
);

/** Parallel links run a lane apart, so full-size crow's feet beside each other overlap. */
const LINK_END_SCALE = 0.5;

const NO_BADGES: Readonly<Record<string, string>> = {};

export type SchemaDiagramProps = Util.ThemedClassName<{
  /** The object and relation types to draw. */
  types: readonly Type.AnyEntity[];
  /** A short label shown on a type's box, by typename. */
  badges?: Readonly<Record<string, string>>;
  /** How many objects there are of each type, by typename. */
  counts?: Readonly<Record<string, number>>;
  /** Puts a button on each object type's box. */
  onOpen?: (typename: string) => void;
}>;

/**
 * An entity-relationship diagram of a set of types, laid out in memory whenever they change and drawn read-only on a
 * canvas that pans and zooms.
 */
export const SchemaDiagram = ({ classNames, types, badges = NO_BADGES, counts, onOpen }: SchemaDiagramProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const model = useMemo(() => createSchemaModel(types), [types]);
  const document = useMemo(() => layoutSchema(model, schemaNodes), [model]);
  const context = useMemo(
    () => ({
      entities: new Map(model.entities.map((entity) => [entity.id, entity])),
      badges,
      counts,
      detailed: isDetailed(model.entities),
      onOpen,
    }),
    [model, badges, counts, onOpen],
  );

  if (model.entities.length === 0) {
    return (
      <Flex center classNames={mx('h-full text-description', classNames)} role='status'>
        {t('schema.empty.message')}
      </Flex>
    );
  }

  return (
    <EntityContext.Provider value={context}>
      <Canvas.Root
        // The canvas fits a drawing once, when it mounts, and another set of types is another drawing.
        key={model.entities.map(({ id }) => id).join()}
        classNames={classNames}
        document={document}
        nodes={schemaNodes}
        grid={LANE}
        margin={0.5}
        theme='flat'
        backgroundGrid='none'
        linkEndScale={LINK_END_SCALE}
        initialDisplay={{ snap: false, guides: false, fit: true }}
        readonly
      >
        <Canvas.Viewport />
      </Canvas.Root>
    </EntityContext.Provider>
  );
};

SchemaDiagram.displayName = 'SchemaDiagram';
