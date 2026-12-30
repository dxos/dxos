//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { createContext, useContext, useMemo } from 'react';

import {
  Canvas,
  type CreateProps,
  type NodeViewProps,
  createNodeRegistry,
  defaultNodePrototypes,
  defaultNodeTypes,
} from '@dxos/react-ui-canvas';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Status from '@dxos/react-ui/Status';
import type * as Util from '@dxos/react-ui/Util';
import { type Node, nodeBase } from '@dxos/scene';

import { translationKey } from '#translations';

import { type ObjectNavigatorSource } from '../../model/index.ts';
import { NodeCard } from '../ObjectBrowser/index.ts';
import { SCHEMA_THEMES } from '../SchemaBrowser/index.ts';
import {
  DEFAULT_NEIGHBORS,
  OBJECT_KIND,
  type ObjectGraphCard,
  centerSize,
  createObjectGraph,
  layoutObjectGraph,
} from './card-graph.ts';

const ObjectNode = Schema.Struct({ kind: Schema.Literal(OBJECT_KIND), ...nodeBase });

const createObjectNode = (props: CreateProps): Node => ({ kind: OBJECT_KIND, ...props });

/** Node views get no host props, so the cards' data reaches them through context. */
const ObjectGraphContext = createContext<{
  source?: ObjectNavigatorSource;
  center?: string;
  cards: ReadonlyMap<string, ObjectGraphCard>;
  onFocusChange?: (id: string) => void;
  onOpen?: (id: string) => void;
}>({ cards: new Map() });

/** Fills the box the canvas gives the node, and is painted as the canvas, which is no surface level of its own. */
const CARD_CLASSNAMES = 'dx-cover overflow-hidden bg-card-surface';

const ObjectView = ({ node: { id } }: NodeViewProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { source, center, cards, onFocusChange, onOpen } = useContext(ObjectGraphContext);
  const more = cards.get(id)?.more;
  if (more !== undefined) {
    return (
      <Card.Root classNames={[CARD_CLASSNAMES, 'border-dashed']} data-testid='object-graph.more'>
        <Card.Header>
          <Card.Title classNames='text-description'>{t('object-graph.more.label', { count: more })}</Card.Title>
        </Card.Header>
      </Card.Root>
    );
  }
  const object = source?.getNode(id);
  if (!object) {
    return null;
  }
  return (
    <NodeCard
      classNames={CARD_CLASSNAMES}
      node={object}
      mode={id === center ? 'full' : 'compact'}
      selected={id === center}
      // The card in the middle is already where a click would put it.
      onSelect={onFocusChange && id !== center ? () => onFocusChange(id) : undefined}
      onOpen={onOpen && (() => onOpen(id))}
    />
  );
};

/** The canvas's node types with the card of an object among them. */
export const objectNodes = createNodeRegistry(
  {
    ...defaultNodeTypes,
    [OBJECT_KIND]: {
      name: 'Object',
      icon: 'ph--cube--regular',
      schema: ObjectNode,
      component: ObjectView,
      create: createObjectNode,
      defaultSize: { width: 3, height: 1 },
      resizable: false,
      palette: false,
      portsPerSide: 1,
      bare: true,
      ring: false,
    },
  },
  defaultNodePrototypes,
);

/** The canvas's grid pitch, by which it sets the links of one gutter apart. */
const LANE = 8;

/** The gap a fit leaves round the drawing, in the canvas's major cells. */
const FIT_MARGIN = 2;

export type ObjectGraphProps = Util.ThemedClassName<{
  source: ObjectNavigatorSource;
  /** The id of the object in the middle. */
  focus?: string;
  /** How many cards a side shows, at most. */
  limit?: number;
  /** Called with the id of another card that is clicked, which a host then puts in the middle. */
  onFocusChange?: (id: string) => void;
  /** Called from the open button of a card whose node has an `openLabel`. */
  onOpen?: (id: string) => void;
}>;

/**
 * One object as a card in the middle of a canvas, between the cards of the objects that point at it, on its left, and
 * of those it points at, on its right; each line is the property or relation that joins the two.
 */
export const ObjectGraph = ({
  classNames,
  source,
  focus,
  limit = DEFAULT_NEIGHBORS,
  onFocusChange,
  onOpen,
}: ObjectGraphProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const model = useMemo(
    () => (focus === undefined ? undefined : createObjectGraph(source, focus, limit)),
    [source, focus, limit],
  );
  const document = useMemo(() => {
    const object = model && source.getNode(model.center);
    return model && object && layoutObjectGraph(model, centerSize(object));
  }, [model, source]);
  const context = useMemo(
    () => ({
      source,
      center: model?.center,
      cards: new Map(model?.cards.map((card) => [card.id, card])),
      onFocusChange,
      onOpen,
    }),
    [source, model, onFocusChange, onOpen],
  );

  if (!model || !document) {
    return (
      <Status.Empty classNames={['h-full', classNames]} data-testid='object-graph.empty'>
        {t('object-graph.empty.message')}
      </Status.Empty>
    );
  }

  return (
    <ObjectGraphContext.Provider value={context}>
      <Canvas.Root
        // The canvas fits a drawing once, when it mounts, and the cards round another object are another drawing.
        key={model.cards.map(({ id }) => id).join()}
        classNames={classNames}
        document={document}
        nodes={objectNodes}
        grid={LANE}
        margin={FIT_MARGIN}
        themes={SCHEMA_THEMES}
        theme='flat'
        backgroundGrid='none'
        initialDisplay={{ snap: false, guides: false, fit: true }}
        readonly
      >
        <Canvas.Viewport />
      </Canvas.Root>
    </ObjectGraphContext.Provider>
  );
};

ObjectGraph.displayName = 'ObjectGraph';
